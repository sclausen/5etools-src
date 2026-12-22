import {ORIGIN__CLASS, RECHARGE__REST_SHORT, SOURCE_KEY__CUSTOM} from "./charactersheet-consts.js";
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
		this._dispSpells = veT`<div></div>`;

		CharacterSheetUiUtil.getField({
			title: "Spellcasting",
			clazz: "ve-h-100",
			clazzBody: "ve-h-100 ve-overflow-y-auto",
			controls: CharacterSheetUiUtil.getBtnAdd({title: "Add Spell", fnClick: () => this._pHandleClick_addSpell()}),
			body: veT`<div>
				<div class="ve-mb-3">${this._dispSources}</div>
				${this._dispSpells}
			</div>`,
		})
			.vee.appendTo(parent);
	}

	async _pHandleClick_addSpell () {
		const comp = this._comp;
		const {spells: spellsKnown, derived: {casters}} = this._ui.ctx;

		const ixCaster = casters.length <= 1
			? 0
			: await InputUiUtil.pGetUserEnum({
				title: "Add Spells To",
				values: [...casters.map(it => it.name), "Custom"],
				fnDisplay: it => it,
				default: 0,
			});
		if (ixCaster == null) return;
		const caster = casters[ixCaster];

		const spells = spellsKnown.filter(it => !it.isGranted && it.sourceKey === (caster?.origin ?? SOURCE_KEY__CUSTOM));
		const refs = await this._ui.pickers.pGetUserSpells({
			filterExpression: caster ? `class=${caster.spellListName}` : null,
			spellsKnown,
			refsSelected: spells.map(it => it.ref),
		});
		this.constructor.doSetSpells({comp, spells, refs, classHash: caster?.classHash});
	}

	/**
	 * @param comp
	 * @param spells The previous selection, as spell metas.
	 * @param refs The new selection, or `null` if the user cancelled.
	 * @param [classHash]
	 */
	static doSetSpells ({comp, spells, refs, classHash = null}) {
		if (!refs) return;

		spells
			.filter(({ref}) => !refs.some(it => it.hash === ref.hash))
			.forEach(({id}) => comp.removeCollectionItem("spells", id));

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
			data: [
				derived.spellcasting.map(it => [it.sourceKey, it.name, it.ability, it.dc.total, it.attack.total]),
				derived.casters.map(caster => this.constructor.getCounts({spells, caster})),
			],
			fn: () => this._update_sources(ctx),
		});
		this._fnsUpdateSources.forEach(fn => fn(ctx));

		this._doIfChanged({
			ident: "spells",
			data: [
				spells.map(({ent, ...rest}) => [rest, ent?.name]),
				state.freeCastsSpent,
				derived.slots,
				derived.pactSlots,
				state.slotsSpent,
				state.pactSlotsSpent,
			],
			fn: () => this._update_spells(ctx),
		});
	}

	_getSourceGroups ({spells, derived: {spellcasting, casters}}) {
		const groups = [];
		spellcasting
			.forEach(source => {
				const caster = casters.find(it => it.origin === source.sourceKey);
				const key = [source.ability, source.dc.total, source.attack.total].join("__");

				const group = groups.find(it => it.key === key && !(it.counts && caster));
				const counts = caster ? this.constructor.getCounts({spells, caster}) : null;
				if (!group) return groups.push({key, source, names: [source.name], counts});

				group.names.push(source.name);
				group.counts ||= counts;
			});
		return groups;
	}

	_update_sources (ctx) {
		this._fnsUpdateSources = [];
		this._dispSources.vee.empty();

		const groups = this._getSourceGroups(ctx);
		if (!groups.length) return CharacterSheetUiUtil.getMuted("No spellcasting").vee.appendTo(this._dispSources);

		groups
			.forEach(({source: {sourceKey, name, ability}, names, counts}) => {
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

				const ptsCounts = [
					{label: "Cantrips", count: counts?.cantrips},
					{label: "Prepared", count: counts?.prepared},
				]
					.filter(({count}) => count && (count.max != null || count.current))
					.map(({label, count}) => `<div class="ve-ml-3 ve-no-wrap"><span class="ve-muted">${label}</span> ${this.constructor.getCountDisplay(count)}</div>`);

				veT`<div class="ve-charsheet__row ve-split-v-center ve-flex-wrap ve-bb-1p">
					<div class="ve-mr-2">${names.join(", ").qq()} <span class="ve-muted">(${Parser.attAbvToFull(ability)})</span></div>
					<div class="ve-flex-v-center ve-flex-wrap">
						${ptsCounts}
						<div class="ve-ml-3 ve-no-wrap"><span class="ve-muted">Save DC</span> ${dc.ele}</div>
						<div class="ve-ml-3 ve-no-wrap">${roller.ele} ${attack.ele}</div>
					</div>
				</div>`
					.vee.appendTo(this._dispSources);
			});
	}

	/* -------------------------------------------- */

	_getEleSlots ({ctx: {state, derived}, level}) {
		const eles = [];

		const count = derived.slots[level - 1];
		if (count) {
			eles.push({
				label: "Slots",
				pips: CharacterSheetUiUtil.getPips({
					count,
					spent: state.slotsSpent[level] || 0,
					title: `Use ${Parser.spLevelToFull(level)}-level slot`,
					fnSet: value => this._comp.setObjectValue("slotsSpent", `${level}`, value || null),
				}),
			});
		}

		if (derived.pactSlots?.level === level) {
			eles.push({
				label: "Pact Magic Slots",
				pips: CharacterSheetUiUtil.getPips({
					count: derived.pactSlots.count,
					spent: state.pactSlotsSpent,
					title: "Use Pact Magic slot",
					fnSet: value => this._comp.state.pactSlotsSpent = value,
				}),
			});
		}

		return eles.map(({label, pips}) => veT`<div class="ve-flex-v-center ve-ml-3"><span class="ve-muted ve-small ve-mr-2">${label}</span>${pips}</div>`);
	}

	static _isPreparable ({ent, isGranted, isPreparable}) { return !!ent?.level && (!isGranted || isPreparable); }

	_getColumns (ctx) {
		const {spells} = ctx;
		return [
			spells.some(it => this.constructor._isPreparable(it)) ? {header: "Prep.", clazz: "ve-w-60p", fnGetCell: it => this._getCell_prepared(it)} : null,
			{header: "Name", fnGetCell: ({ref, ent}) => CharacterSheetUiUtil.getLink({ref, ent})},
			{header: "Time", fnGetCell: ({ent}) => ent ? PageFilterSpells.getTblTimeStr(ent.time[0]) : ""},
			{header: "Range", clazz: "ve-no-wrap", fnGetCell: ({ent}) => ent ? Parser.spRangeToFull(ent.range) : ""},
			{header: "Notes", clazz: "ve-mobile-sm__hidden", fnGetCell: it => this._getCell_notes(it)},
			spells.some(it => it.freeCasts) ? {header: "Free Casts", fnGetCell: it => this._getCell_freeCasts({ctx, spellMeta: it})} : null,
			{header: "Source", clazz: "ve-mobile-sm__hidden", fnGetCell: ({sourceName}) => sourceName.qq()},
			spells.some(it => !it.isGranted) ? {header: "", clazz: "ve-text-right", fnGetCell: it => this._getCell_delete(it)} : null,
		]
			.filter(Boolean);
	}

	_update_spells (ctx) {
		const {spells, derived} = ctx;
		this._dispSpells.vee.empty();

		const levels = [
			...spells.map(it => it.ent?.level ?? -1),
			...derived.slots.map((count, ix) => count ? ix + 1 : null).filter(Boolean),
			...derived.pactSlots ? [derived.pactSlots.level] : [],
		]
			.unique()
			.sort(SortUtil.ascSort);
		if (!levels.length) return;

		const columns = this._getColumns(ctx);

		const bodies = levels
			.map(level => {
				const rows = spells
					.filter(it => (it.ent?.level ?? -1) === level)
					.sort((a, b) => SortUtil.ascSortLower(a.ent?.name ?? a.ref.name, b.ent?.name ?? b.ref.name))
					.map(spellMeta => veT`<tr>${columns.map(({clazz = "", fnGetCell}) => veT`<td class="${clazz}">${fnGetCell(spellMeta)}</td>`)}</tr>`);

				return veT`<tbody>
					<tr><td colspan="${columns.length}" class="ve-bb-1p ve-pt-3">
						<div class="ve-flex-v-center ve-flex-wrap">
							<div class="ve-charsheet__group-header">${level < 0 ? "Not Found" : level ? `${Parser.spLevelToFull(level)} Level` : "Cantrips"}</div>
							<div class="ve-flex-v-center ve-flex-wrap">${this._getEleSlots({ctx, level})}</div>
						</div>
					</td></tr>
					${rows}
				</tbody>`;
			});

		veT`<table class="ve-charsheet__table ve-w-100 stripe-even-table">
			${spells.length ? veT`<thead><tr>${columns.map(({header, clazz = ""}) => `<th class="${clazz}">${header}</th>`)}</tr></thead>` : null}
			${bodies}
		</table>`
			.vee.appendTo(this._dispSpells);
	}

	_getCell_prepared (spellMeta) {
		const {id, ent, isPreparable, isPrepared} = spellMeta;
		if (!ent?.level) return "";
		if (!this.constructor._isPreparable(spellMeta)) return `<span class="ve-muted" title="Always prepared">Always</span>`;

		return CharacterSheetUiUtil.getPips({
			count: 1,
			spent: isPrepared ? 1 : 0,
			title: `Prepare ${ent.name}`,
			fnSet: value => isPreparable
				? this._comp.setObjectValue("spellsPrepared", CharacterSheetPlay.getSpellKey(spellMeta), value ? true : null)
				: this._comp.updateCollectionItem("spells", id, {isPrepared: !!value}),
		});
	}

	_getCell_notes ({ent}) {
		if (!ent) return "";
		return [
			ent.duration?.some(it => it.concentration) ? "Concentration" : null,
			ent.meta?.ritual ? "Ritual" : null,
			ent.components?.m ? `<span class="ve-help-subtle" title="${`${ent.components.m.text || ent.components.m}`.qq()}">Material</span>` : null,
		]
			.filter(Boolean)
			.join(", ");
	}

	_getCell_freeCasts ({ctx, spellMeta}) {
		const {ref, ent, freeCasts} = spellMeta;
		if (!freeCasts) return "";

		const keySpell = CharacterSheetPlay.getSpellKey(spellMeta);
		const pips = CharacterSheetUiUtil.getPips({
			count: freeCasts.count,
			spent: ctx.state.freeCastsSpent[keySpell] || 0,
			title: `Cast ${CharacterSheetUtil.getRefDisplayName({ref, ent})} without a slot`,
			fnSet: value => this._comp.setObjectValue("freeCastsSpent", keySpell, value || null),
		});
		return veT`<div class="ve-flex-v-center">${pips}<span class="ve-muted ve-small ve-no-wrap ve-ml-1 ve-mobile-sm__hidden">${freeCasts.recharge === RECHARGE__REST_SHORT ? "Short Rest" : "Long Rest"}</span></div>`;
	}

	_getCell_delete ({id, ref, ent, isGranted}) {
		if (isGranted) return "";
		return CharacterSheetUiUtil.getBtnDelete({
			title: `Delete ${CharacterSheetUtil.getRefDisplayName({ref, ent})}`,
			fnClick: () => this._comp.removeCollectionItem("spells", id),
		});
	}
}
