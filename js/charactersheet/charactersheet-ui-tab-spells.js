import {ORIGIN__CLASS, SOURCE_KEY__CUSTOM} from "./charactersheet-consts.js";
import {CharacterSheetPlay} from "./charactersheet-play.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";
import {CharacterSheetUiModuleBase, CharacterSheetUiUtil} from "./charactersheet-ui-util.js";
import {CharacterSheetUiValue} from "./charactersheet-ui-value.js";

export class CharacterSheetUiTabSpells extends CharacterSheetUiModuleBase {
	static NAME = "Spells";

	constructor (...args) {
		super(...args);

		this._fnsUpdateSources = [];
	}

	render (parent) {
		this._dispSources = veT`<div></div>`;
		this._dispSlots = veT`<div></div>`;
		this._dispSpells = veT`<div></div>`;

		CharacterSheetUiUtil.getField({
			title: "Spellcasting",
			clazz: "ve-h-100",
			clazzBody: "ve-h-100 ve-overflow-y-auto",
			controls: CharacterSheetUiUtil.getBtnAdd({title: "Add Spell", fnClick: () => this._pHandleClick_addSpell()}),
			body: veT`<div>
				<div class="ve-charsheet__columns ve-mb-2">${this._dispSources}${this._dispSlots}</div>
				${this._dispSpells}
			</div>`,
		})
			.vee.appendTo(parent);
	}

	async _pHandleClick_addSpell () {
		const comp = this._comp;
		const {casters} = this._ui.ctx.derived;

		const ixCaster = casters.length <= 1
			? 0
			: await InputUiUtil.pGetUserEnum({
				title: "Add Spells To",
				values: [...casters.map(it => it.name), "Custom"],
				fnDisplay: it => it,
				default: casters[0].name,
			});
		if (ixCaster == null) return;
		const caster = casters[ixCaster];

		const refs = await this._ui.pickers.pGetUserSpells({filterExpression: caster ? `class=${caster.spellListName}` : null});
		this.constructor.doAddSpells({comp, refs, classHash: caster?.classHash});
	}

	static doAddSpells ({comp, refs, classHash = null}) {
		const sourceKey = classHash ? ORIGIN__CLASS : SOURCE_KEY__CUSTOM;
		refs
			.filter(ref => !comp.state.spells.some(({entity}) => entity.sourceKey === sourceKey && entity.classHash === classHash && entity.ref.hash === ref.hash))
			.forEach(ref => comp.addCollectionItem("spells", {ref, sourceKey, classHash, isPrepared: true}));
	}

	/* -------------------------------------------- */

	static getCounts ({spells, caster}) {
		const spellsClass = spells.filter(it => it.sourceKey === caster.origin && it.ent && (!it.isGranted || it.isPreparable));
		return {
			cantrips: {current: spellsClass.filter(it => it.ent.level === 0).length, max: caster.cantrips},
			prepared: {current: spellsClass.filter(it => it.ent.level > 0 && it.isPrepared).length, max: caster.prepared},
		};
	}

	static getCountDisplay ({current, max}) {
		const text = max == null ? `${current}` : `${current} / ${max}`;
		if (max == null || current <= max) return text;
		return `<span class="ve-charsheet__value--modified" title="More than your class allows">${text}!</span>`;
	}

	update (ctx) {
		const {state, derived, spells} = ctx;

		this._doIfChanged({
			ident: "sources",
			data: derived.spellcasting.map(it => [it.sourceKey, it.name, it.ability, it.dc.total, it.attack.total]),
			fn: () => this._update_sources(ctx),
		});
		this._fnsUpdateSources.forEach(fn => fn(ctx));

		this._doIfChanged({
			ident: "slots",
			data: [derived.slots, derived.pactSlots, state.slotsSpent, state.pactSlotsSpent, this._getCasterCounts(ctx)],
			fn: () => this._update_slots(ctx),
		});

		this._doIfChanged({
			ident: "spells",
			data: [spells.map(({ent, ...rest}) => [rest, ent?.name]), state.freeCastsSpent],
			fn: () => this._update_spells(ctx),
		});
	}

	_getCasterCounts ({spells, derived: {casters}}) {
		return casters.map(caster => ({name: caster.name, ...this.constructor.getCounts({spells, caster})}));
	}

	_update_sources (ctx) {
		this._fnsUpdateSources = [];
		this._dispSources.vee.empty();

		const {spellcasting} = ctx.derived;
		if (!spellcasting.length) return CharacterSheetUiUtil.getMuted("No spellcasting").vee.appendTo(this._dispSources);

		const getKey = it => [it.ability, it.dc.total, it.attack.total].join("__");
		const isUniform = spellcasting.map(getKey).unique().length === 1;

		(isUniform ? [spellcasting[0]] : spellcasting)
			.forEach(({sourceKey, name, ability}) => {
				const getSource = ctx => ctx.derived.spellcasting.find(it => it.sourceKey === sourceKey);
				const dc = CharacterSheetUiValue.getEle({ui: this._ui, name: `${name} Spell Save DC`, fnGetValue: ctx => getSource(ctx)?.dc});
				const attack = CharacterSheetUiValue.getEle({ui: this._ui, name: `${name} Spell Attack`, fnGetValue: ctx => getSource(ctx)?.attack, fnFormat: UiUtil.intToBonus});
				const roller = CharacterSheetUiUtil.getRollerD20({name: "Spell Attack", display: "Attack"});
				this._fnsUpdateSources.push(
					dc.update,
					attack.update,
					ctx => {
						const source = getSource(ctx);
						if (source) roller.update(source.attack.total);
					},
				);

				CharacterSheetUiUtil.getRow({
					name: `${isUniform ? "" : `${name.qq()}: `}${Parser.attAbvToFull(ability)}`,
					value: veT`<div class="ve-flex-v-center"><span class="ve-muted ve-mr-1">Save DC</span>${dc.ele}<span class="ve-ml-3 ve-mr-1">${roller.ele}</span>${attack.ele}</div>`,
				})
					.vee.appendTo(this._dispSources);
			});
	}

	_update_slots (ctx) {
		const {state, derived} = ctx;
		this._dispSlots.vee.empty();

		const counts = this._getCasterCounts(ctx);
		counts
			.flatMap(({name, cantrips, prepared}) => [
				{name, label: "Cantrips", count: cantrips},
				{name, label: "Prepared", count: prepared},
			])
			.filter(({count}) => count.max != null || count.current)
			.forEach(({name, label, count}) => {
				CharacterSheetUiUtil.getRow({
					name: `${counts.length > 1 ? `${name.qq()} ` : ""}${label}`,
					value: this.constructor.getCountDisplay(count),
				})
					.vee.appendTo(this._dispSlots);
			});

		derived.slots
			.forEach((count, ix) => {
				if (!count) return;
				const level = ix + 1;
				CharacterSheetUiUtil.getRow({
					name: `${Parser.spLevelToFull(level)}-Level Slots`,
					value: CharacterSheetUiUtil.getPips({
						count,
						spent: state.slotsSpent[level] || 0,
						title: `Use ${Parser.spLevelToFull(level)}-level slot`,
						fnSet: value => this._comp.setObjectValue("slotsSpent", `${level}`, value || null),
					}),
				})
					.vee.appendTo(this._dispSlots);
			});

		if (!derived.pactSlots) return;
		CharacterSheetUiUtil.getRow({
			name: `Pact Magic Slots (${Parser.spLevelToFull(derived.pactSlots.level)})`,
			value: CharacterSheetUiUtil.getPips({
				count: derived.pactSlots.count,
				spent: state.pactSlotsSpent,
				title: "Use Pact Magic slot",
				fnSet: value => this._comp.state.pactSlotsSpent = value,
			}),
		})
			.vee.appendTo(this._dispSlots);
	}

	/* -------------------------------------------- */

	_update_spells (ctx) {
		this._dispSpells.vee.empty();

		const byLevel = {};
		ctx.spells.forEach(it => (byLevel[it.ent?.level ?? -1] ||= []).push(it));

		Object.entries(byLevel)
			.sort(([lvlA], [lvlB]) => SortUtil.ascSort(Number(lvlA), Number(lvlB)))
			.forEach(([lvl, spells]) => {
				const level = Number(lvl);
				const rows = spells
					.sort((a, b) => SortUtil.ascSortLower(a.ent?.name ?? a.ref.name, b.ent?.name ?? b.ref.name))
					.map(spellMeta => this._getRow({ctx, spellMeta}));

				veT`<div class="ve-mb-2">
					<div class="ve-charsheet__group-header">${level < 0 ? "Not Found" : level ? `${Parser.spLevelToFull(level)} Level` : "Cantrips"}</div>
					<table class="ve-charsheet__table ve-w-100 stripe-even-table">
						<thead><tr><th class="ve-w-48p">${level > 0 ? "Prep." : ""}</th><th>Name</th><th>Time</th><th>Range</th><th title="Concentration/Ritual/Material">C/R/M</th><th>Source</th><th></th></tr></thead>
						<tbody>${rows}</tbody>
					</table>
				</div>`
					.vee.appendTo(this._dispSpells);
			});
	}

	_getRow ({ctx, spellMeta}) {
		const {id, uid, ref, ent, isGranted, isPreparable, isPrepared, freeCasts, sourceKey, sourceName} = spellMeta;

		const keySpell = CharacterSheetPlay.getSpellKey(spellMeta);

		const ptPrepared = !ent?.level
			? ""
			: isGranted && !isPreparable
				? `<span title="Always prepared">Always</span>`
				: CharacterSheetUiUtil.getPips({
					count: 1,
					spent: isPrepared ? 1 : 0,
					title: `Prepare ${ent.name}`,
					fnSet: value => isPreparable
						? this._comp.setObjectValue("spellsPrepared", keySpell, value ? true : null)
						: this._comp.updateCollectionItem("spells", id, {isPrepared: !!value}),
				});

		const ptFreeCasts = freeCasts
			? CharacterSheetUiUtil.getPips({
				count: freeCasts.count,
				spent: ctx.state.freeCastsSpent[keySpell] || 0,
				title: `Cast ${CharacterSheetUtil.getRefDisplayName({ref, ent})} without a slot`,
				fnSet: value => this._comp.setObjectValue("freeCastsSpent", keySpell, value || null),
			})
			: null;

		const flags = ent
			? [
				ent.duration?.some(it => it.concentration) ? `<span title="Concentration">C</span>` : null,
				ent.meta?.ritual ? `<span title="Ritual">R</span>` : null,
				ent.components?.m ? `<span title="Material: ${`${ent.components.m.text || ent.components.m}`.qq()}">M</span>` : null,
			]
				.filter(Boolean)
				.join(", ")
			: "";

		return veT`<tr>
			<td>${ptPrepared}</td>
			<td><div class="ve-flex-v-center">${CharacterSheetUiUtil.getLink({ref, ent})}${ptFreeCasts ? veT`<div class="ve-ml-2">${ptFreeCasts}</div>` : null}</div></td>
			<td>${ent ? PageFilterSpells.getTblTimeStr(ent.time[0]) : ""}</td>
			<td>${ent ? Parser.spRangeToFull(ent.range) : ""}</td>
			<td>${flags}</td>
			<td>${sourceName.qq()}</td>
			<td class="ve-text-right">${isGranted ? "" : CharacterSheetUiUtil.getBtnDelete({title: `Delete ${CharacterSheetUtil.getRefDisplayName({ref, ent})}`, fnClick: () => this._comp.removeCollectionItem("spells", id)})}</td>
		</tr>`;
	}
}
