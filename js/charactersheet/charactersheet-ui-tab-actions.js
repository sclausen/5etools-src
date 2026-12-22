import {KEY__UNARMED_STRIKE, RECHARGE__NONE, RECHARGE__REST_LONG, RECHARGE__REST_SHORT, RECHARGES} from "./charactersheet-consts.js";
import {CharacterSheetGrants} from "./charactersheet-grants.js";
import {CharacterSheetPlay} from "./charactersheet-play.js";
import {CharacterSheetUiSources} from "./charactersheet-ui-sources.js";
import {CharacterSheetUiModuleBase, CharacterSheetUiUtil} from "./charactersheet-ui-util.js";
import {CharacterSheetUiValue} from "./charactersheet-ui-value.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";

export class CharacterSheetUiTabActions extends CharacterSheetUiModuleBase {
	static NAME = "Actions";

	static MAX_RESOURCE_PIPS = 10;

	static RECHARGE_TO_DISPLAY = {
		[RECHARGE__REST_SHORT]: "Short Rest",
		[RECHARGE__REST_LONG]: "Long Rest",
		[RECHARGE__NONE]: "No Recharge",
	};

	static PROF_TYPE_TO_DISPLAY = {
		"armor": "Armor",
		"weapon": "Weapons",
		"tool": "Tools",
		"language": "Languages",
	};

	constructor (...args) {
		super(...args);

		this._fnsUpdateAttacks = [];
	}

	render (parent) {
		this._dispAttacks = veT`<div></div>`;
		this._dispActivities = veT`<div></div>`;
		this._dispEffectsActive = veT`<div></div>`;
		this._dispResources = veT`<div></div>`;
		this._dispConditions = veT`<div></div>`;
		this._dispDefenses = veT`<div></div>`;
		this._dispProficiencies = veT`<div></div>`;
		this._dispConcentrationRollMode = veT`<div class="ve-muted ve-small"></div>`;

		const iptConcentration = ComponentUiUtil.getIptStr(this._comp, "concentration", {placeholder: "None"})
			.vee.attr("aria-label", "Concentrating on")
			.vee.onn("change", () => this._comp.assign(CharacterSheetPlay.getConcentrationChanged({state: this._comp.state, concentration: iptConcentration.vee.val()})));
		const btnAddEffect = CharacterSheetUiUtil.getBtnAdd({title: "Activate an Effect", fnClick: () => this._pHandleClick_addEffect()});

		const btnAddResource = CharacterSheetUiUtil.getBtnAdd({title: "Add Resource", fnClick: () => this._pHandleClick_addResource()});
		const btnAddCondition = CharacterSheetUiUtil.getBtnAdd({title: "Add Condition", fnClick: () => this._pHandleClick_addCondition()});

		const bodyConditions = veT`<div>
			<label class="ve-charsheet__row ve-split-v-center ve-bb-1p ve-mb-0"><div class="ve-mr-2"><div class="ve-no-wrap">Concentrating on</div>${this._dispConcentrationRollMode}</div>${iptConcentration}</label>
			${this._dispConditions}
		</div>`;

		veT`<div class="ve-flex-col ve-h-100 ve-overflow-y-auto">
			${CharacterSheetUiUtil.getField({title: "Attacks & Damage Spells", body: this._dispAttacks, clazz: "ve-mb-2 ve-no-shrink"})}
			${CharacterSheetUiUtil.getField({title: "Features & Items", body: this._dispActivities, clazz: "ve-mb-2 ve-no-shrink"})}
			<div class="ve-charsheet__columns">
				${CharacterSheetUiUtil.getField({title: "Resources", body: this._dispResources, controls: btnAddResource})}
				${CharacterSheetUiUtil.getField({title: "Active Effects", body: this._dispEffectsActive, controls: btnAddEffect})}
				${CharacterSheetUiUtil.getField({title: "Conditions", body: bodyConditions, controls: btnAddCondition})}
				${CharacterSheetUiUtil.getField({title: "Defenses & Senses", body: this._dispDefenses})}
				${CharacterSheetUiUtil.getField({title: "Proficiencies & Training", body: this._dispProficiencies})}
			</div>
		</div>`
			.vee.appendTo(parent);
	}

	static _getEffectDisplayName (effect) { return CharacterSheetGrants.getEffectSwitchableName(effect); }

	async _pHandleClick_addEffect () {
		const ctx = this._ui.ctx;
		const values = ctx.effectsSwitchable
			.filter(it => !ctx.state.effectsActive?.[it.id])
			.sort((a, b) => SortUtil.ascSortLower(this.constructor._getEffectDisplayName(a), this.constructor._getEffectDisplayName(b)));
		if (!values.length) return JqueryUtil.doToast({type: "info", content: "None of your features, items or prepared spells has an effect to switch on."});

		const effect = await InputUiUtil.pGetUserEnum({
			title: "Activate an Effect",
			values,
			fnDisplay: it => `${this.constructor._getEffectDisplayName(it)} (${it.durationText})`,
			isResolveItem: true,
		});
		if (!effect) return;

		this._comp.assign(CharacterSheetPlay.getEffectActivated({
			state: this._comp.state,
			effect,
			isConcentration: !!effect.isConcentration,
			concentrationName: effect.source.name,
		}));
	}

	_update_effectsActive (ctx) {
		const {state, grants} = ctx;
		this._dispEffectsActive.vee.empty();

		const entries = Object.entries(state.effectsActive || {});
		if (!entries.length) return CharacterSheetUiUtil.getMuted("None").vee.appendTo(this._dispEffectsActive);

		entries.forEach(([id, {isConcentration}]) => {
			const effect = ctx.effectsSwitchable.find(it => it.id === id);
			const source = effect
				? {name: this.constructor._getEffectDisplayName(effect), ref: effect.source.ref}
				: grants.effects.find(it => it.id === id)?.source || {name: "Unavailable effect", ref: null};
			const ptDuration = [effect?.durationText, isConcentration ? "Concentration" : null].filter(Boolean).join(", ");

			veT`<div class="ve-charsheet__row ve-split-v-center ve-bb-1p">
				<div class="ve-flex-v-center ve-min-w-0">${CharacterSheetUiUtil.getLinkModifierSource(source)}<span class="ve-muted ve-small ve-ml-2">${ptDuration.qq()}</span></div>
				${CharacterSheetUiUtil.getBtnDelete({title: `End ${source.name}`, fnClick: () => this._comp.assign(CharacterSheetPlay.getEffectEnded({state: this._comp.state, id}))})}
			</div>`
				.vee.appendTo(this._dispEffectsActive);
		});
	}

	_update_activities (ctx) {
		const {derived} = ctx;
		this._dispActivities.vee.empty();

		if (!derived.activities.length) return CharacterSheetUiUtil.getMuted("None").vee.appendTo(this._dispActivities);

		veT`<table class="ve-charsheet__table ve-w-100 stripe-even-table">
			<thead><tr><th>Name</th><th>Time</th><th>Attack/DC</th><th>Effect</th><th>Range</th><th class="ve-text-right">Uses</th></tr></thead>
			<tbody>${derived.activities.map(activity => this._getRowActivity({ctx, activity}))}</tbody>
		</table>`
			.vee.appendTo(this._dispActivities);
	}

	static _getRollsDisplay ({rolls, tag, name}) {
		return rolls
			.map(({formula, formulaRaw, types}) => {
				const ptTypes = types.filter(it => it !== "healing").map(it => it.toTitleCase()).join("/");
				const ptRoll = formula
					? Renderer.get().render(`{@${tag} ${formula}||${name}}`)
					: `<span class="ve-muted" title="Could not be worked out from the data. See the feature.">${formulaRaw.qq()}</span>`;
				return [ptRoll, ptTypes].filter(Boolean).join(" ");
			})
			.join(" + ");
	}

	_getRowActivity ({ctx, activity}) {
		const {name, source, activationText, condition, rangeText, attack, save, damage, healing, consumes, effectsSwitchable} = activity;

		const ptAttack = [
			attack != null ? Renderer.get().render(`{@hit ${attack}||${name}}`) : null,
			save ? `${save.dc != null ? `DC ${save.dc}` : `<span class="ve-muted" title="Could not be worked out from the data. See the feature.">DC -</span>`} ${save.abilities.map(it => it.toUpperCase()).join("/")}` : null,
		]
			.filter(Boolean)
			.join(", ") || "-";

		const ptEffect = [
			this.constructor._getRollsDisplay({rolls: damage, tag: "damage", name}),
			healing.length ? `${this.constructor._getRollsDisplay({rolls: healing, tag: "dice", name})} healing` : null,
		]
			.filter(Boolean)
			.join(", ") || "-";

		const metasConsume = consumes
			.map(({resourceKey, amount}) => ({resource: ctx.derived.resources.find(it => it.key === resourceKey), amount}))
			.filter(it => it.resource);
		const resource = metasConsume.find(it => it.amount > 0)?.resource;
		const ptUse = [
			...metasConsume.map(({resource, amount}) => amount > 0 ? `spending ${amount} ${resource.name}` : `regaining ${-amount} ${resource.name}`),
			...effectsSwitchable.map(it => `switching on ${this.constructor._getEffectDisplayName(it)}`),
		]
			.join(", ");
		const btnUse = ptUse
			? veT`<button class="ve-btn ve-btn-xxs ve-btn-default" title="${`Use ${name}: ${ptUse}`.qq()}" aria-label="${`Use ${name}: ${ptUse}`.qq()}">Use</button>`
				.vee.onn("click", () => {
					const activityCur = this._ui.ctx.derived.activities.find(it => it.id === activity.id) || activity;
					const problem = CharacterSheetPlay.getActivityUseProblem({derived: this._ui.ctx.derived, activity: activityCur});
					if (problem) return JqueryUtil.doToast({type: "warning", content: problem});
					this._comp.assign(CharacterSheetPlay.getActivityUsed({state: this._comp.state, derived: this._ui.ctx.derived, activity: activityCur}));
				})
			: null;

		return veT`<tr>
			<td>${CharacterSheetUiUtil.getLinkModifierSource({name, ref: source.ref})}</td>
			<td ${condition ? `title="${condition.qq()}"` : ""}>${activationText.qq()}${condition ? "*" : ""}</td>
			<td>${ptAttack}</td>
			<td>${ptEffect}</td>
			<td>${(rangeText || "-").qq()}</td>
			<td><div class="ve-flex-v-center ve-flex-h-right">${resource ? `<span class="ve-muted ve-small ve-mr-1">${resource.max - resource.spent}/${resource.max}</span>` : ""}${btnUse}</div></td>
		</tr>`;
	}

	async _pHandleClick_addResource () {
		const name = await InputUiUtil.pGetUserString({title: "Resource Name"});
		if (!name?.trim()) return;
		const max = await InputUiUtil.pGetUserNumber({title: "Maximum Uses", min: 1, max: 100, int: true, default: 1});
		if (max == null) return;
		const recharge = await InputUiUtil.pGetUserEnum({
			title: "Recharge",
			values: RECHARGES,
			fnDisplay: it => this.constructor.RECHARGE_TO_DISPLAY[it],
			isResolveItem: true,
			default: RECHARGE__REST_LONG,
		});
		if (recharge == null) return;
		this._comp.addCollectionItem("resources", {name: name.trim(), max, spent: 0, recharge});
	}

	async _pHandleClick_addCondition () {
		const values = Parser.CONDITIONS.filter(it => it !== "exhaustion" && !this._comp.state.conditions.includes(it));
		const condition = await InputUiUtil.pGetUserEnum({title: "Add Condition", values, fnDisplay: it => it.toTitleCase(), isResolveItem: true});
		if (condition == null) return;
		this._comp.state.conditions = [...this._comp.state.conditions, condition];
	}

	/* -------------------------------------------- */

	update (ctx) {
		const {state, derived, grants} = ctx;

		this._dispConcentrationRollMode.vee.txt(CharacterSheetUiValue.getRollModeText(derived.concentration) || "");

		this._doIfChanged({
			ident: "attacks",
			data: [
				this.constructor.getAttacks(ctx).map(it => [it.id, it.name, it.profLevel, it.isMasteryActive]),
				this.constructor.getSpellsAttack(ctx).map(it => [it.uid, it.sourceKey, it.freeCasts]),
				state.freeCastsSpent,
				derived.level,
			],
			fn: () => this._update_attacks(ctx),
		});
		this._fnsUpdateAttacks.forEach(fn => fn(ctx));

		this._doIfChanged({ident: "activities", data: [derived.activities, derived.resources], fn: () => this._update_activities(ctx)});
		this._doIfChanged({ident: "effectsActive", data: [state.effectsActive, ctx.effectsSwitchable.map(it => it.id)], fn: () => this._update_effectsActive(ctx)});
		this._doIfChanged({ident: "resources", data: [state.resources, derived.resources], fn: () => this._update_resources(ctx)});
		this._doIfChanged({ident: "conditions", data: state.conditions, fn: () => this._update_conditions(ctx)});
		this._doIfChanged({ident: "defenses", data: [derived.defenseSources, derived.senses, derived.damageReductions], fn: () => this._update_defenses(ctx)});
		this._doIfChanged({ident: "proficiencies", data: [grants.proficiencies, grants.originToName, grants.originToRef], fn: () => this._update_proficiencies(ctx)});
	}

	static getSpellsAttack ({spells}) {
		return spells
			.filter(it => it.ent?.damageInflict?.length && (it.ent.level === 0 || it.isPrepared))
			.sort((a, b) => SortUtil.ascSort(a.ent.level, b.ent.level) || SortUtil.ascSortLower(a.ent.name, b.ent.name));
	}

	static getAttacks ({derived}) { return [...derived.weapons, derived.unarmedStrike]; }

	_update_attacks (ctx) {
		this._fnsUpdateAttacks = [];
		this._dispAttacks.vee.empty();

		const rows = [
			...this.constructor.getAttacks(ctx).map(weapon => this._getRowWeapon({ctx, weapon})),
			...this.constructor.getSpellsAttack(ctx).map(spellMeta => this._getRowSpell({ctx, spellMeta})),
		];

		veT`<table class="ve-charsheet__table ve-w-100 stripe-even-table">
			<thead><tr><th>Name</th><th>Attack/DC</th><th>Damage</th><th>Range</th><th>Notes</th></tr></thead>
			<tbody>${rows}</tbody>
		</table>`
			.vee.appendTo(this._dispAttacks);
	}

	_getRowWeapon ({ctx, weapon}) {
		const getWeapon = ctx => this.constructor.getAttacks(ctx).find(it => it.id === weapon.id);
		const dispAttack = veT`<span class="ve-mr-1"></span>`;
		const dispDamage = veT`<span class="ve-mr-1"></span>`;
		const dispDamageBonus = veT`<span class="ve-ml-1"></span>`;

		const {ele: eleAttack, update: updateAttack} = CharacterSheetUiValue.getEle({ui: this._ui, name: `${weapon.name} Attack`, fnGetValue: ctx => getWeapon(ctx)?.attack, fnFormat: () => "", clazz: "ve-charsheet__value--edit"});
		const {ele: eleDamage, update: updateDamage} = CharacterSheetUiValue.getEle({ui: this._ui, name: `${weapon.name} Damage`, fnGetValue: ctx => getWeapon(ctx)?.damage, fnFormat: () => "", clazz: "ve-charsheet__value--edit"});

		this._fnsUpdateAttacks.push(
			updateAttack,
			updateDamage,
			ctx => {
				const cur = getWeapon(ctx);
				if (!cur) return;
				dispAttack.vee.html(Renderer.get().render(`{@hit ${cur.attack.total}||${cur.name}}`));

				const ptBonus = cur.damage.total ? ` ${cur.damage.total < 0 ? "-" : "+"} ${Math.abs(cur.damage.total)}` : "";
				dispDamage.vee.html([cur.damageDice, cur.damageDiceVersatile]
					.filter(Boolean)
					.map(dice => Renderer.get().render(`{@damage ${dice}${ptBonus}||${cur.name}}`))
					.join(" / ") || `${Math.max(0, cur.damage.total)}`);
				dispDamageBonus.vee.html(cur.damageDiceBonus
					.map(({dice, type}) => `+ ${Renderer.get().render(`{@damage ${dice}||${cur.name}}`)} ${(type || "").toTitleCase().qq()}`)
					.join(" "));
			},
		);

		const notes = [
			weapon.profLevel ? null : `<span title="You are not proficient with this weapon">Not proficient</span>`,
			weapon.mastery ? `<span class="${weapon.isMasteryActive ? "" : "ve-muted"}" title="Mastery property${weapon.isMasteryActive ? "" : " (not chosen)"}">${weapon.mastery}</span>` : null,
		]
			.filter(Boolean)
			.join(", ");

		const eleName = weapon.id === KEY__UNARMED_STRIKE
			? Renderer.get().render(`{@variantrule Unarmed Strike|${Parser.SRC_XPHB}}`)
			: CharacterSheetUiUtil.getLink({ref: ctx.state.inventory.find(it => it.id === weapon.id).entity.ref, ent: ctx.resolved.items[weapon.id]});

		return veT`<tr>
			<td>${eleName}</td>
			<td><div class="ve-flex-v-center">${dispAttack}${eleAttack}</div></td>
			<td><div class="ve-flex-v-center">${dispDamage}${eleDamage}<span class="ve-ml-1">${weapon.damageType ? Parser.dmgTypeToFull(weapon.damageType).toTitleCase() : ""}</span>${dispDamageBonus}</div></td>
			<td>${weapon.range}</td>
			<td>${notes}</td>
		</tr>`;
	}

	_getRowSpell ({ctx, spellMeta}) {
		const {ent, ref, sourceKey, freeCasts} = spellMeta;
		const dispAttack = veT`<span></span>`;

		this._fnsUpdateAttacks.push(ctx => {
			const source = ctx.derived.spellcasting.find(it => it.sourceKey === sourceKey) || ctx.derived.spellcasting[0];
			if (!source) return dispAttack.vee.txt("-");
			dispAttack.vee.html([
				ent.spellAttack?.length ? Renderer.get().render(`{@hit ${source.attack.total}||${ent.name}}`) : null,
				ent.savingThrow?.length ? `DC ${source.dc.total} ${ent.savingThrow.map(it => it.slice(0, 3).toTitleCase()).join("/")}` : null,
			]
				.filter(Boolean)
				.join(", ") || "-");
		});

		const damage = CharacterSheetUtil.getSpellDamageDice({ent, level: ctx.derived.level})
			.map(dice => Renderer.get().render(`{@damage ${dice}||${ent.name}}`))
			.join(" or ");

		const keySpell = CharacterSheetPlay.getSpellKey(spellMeta);
		const eleFreeCasts = freeCasts
			? veT`<div class="ve-ml-2">${CharacterSheetUiUtil.getPips({
				count: freeCasts.count,
				spent: ctx.state.freeCastsSpent[keySpell] || 0,
				title: `Cast ${ent.name} without a slot`,
				fnSet: value => this._comp.setObjectValue("freeCastsSpent", keySpell, value || null),
			})}</div>`
			: null;

		return veT`<tr>
			<td>${CharacterSheetUiUtil.getLink({ref, ent})}</td>
			<td>${dispAttack}</td>
			<td>${damage} ${ent.damageInflict.map(it => it.toTitleCase()).join("/")}</td>
			<td>${Parser.spRangeToFull(ent.range)}</td>
			<td><div class="ve-flex-v-center">${ent.level ? `${Parser.spLevelToFull(ent.level)} Level` : "Cantrip"}${eleFreeCasts}</div></td>
		</tr>`;
	}

	/* -------------------------------------------- */

	_update_resources ({state, derived}) {
		this._dispResources.vee.empty();

		const isMultiple = derived.resources.map(it => it.className).filter(Boolean).unique().length > 1;

		const rows = [
			...derived.resources
				.map(({key, name, className, source, max, spent, rechargeShort, isRechargeLong}) => this._getRowResource({
					name: isMultiple && className ? `${name} (${className})` : name,
					source,
					max,
					spent,
					recharge: CharacterSheetPlay.getRechargeDisplay({rechargeShort, isRechargeLong}),
					fnSet: value => this._comp.setObjectValue("classResourcesSpent", key, value || null),
				})),
			...state.resources
				.map(({id, entity: {name, max, spent, recharge}}) => this._getRowResource({
					name,
					max,
					spent,
					recharge: this.constructor.RECHARGE_TO_DISPLAY[recharge],
					fnSet: value => this._comp.updateCollectionItem("resources", id, {spent: value}),
					fnDelete: () => this._comp.removeCollectionItem("resources", id),
				})),
		];

		if (!rows.length) return CharacterSheetUiUtil.getMuted("None").vee.appendTo(this._dispResources);
		rows.forEach(row => row.vee.appendTo(this._dispResources));
	}

	_getRowResource ({name, source = null, max, spent, recharge = null, fnSet, fnDelete = null}) {
		return CharacterSheetUiUtil.getRow({
			name: source ? CharacterSheetUiUtil.getLinkModifierSource({...source, name}) : name.qq(),
			title: recharge,
			value: veT`<div class="ve-flex-v-center">
				${this._getEleUses({name, max, spent, fnSet})}
				${recharge ? `<span class="ve-muted ve-small ve-ml-2">${recharge}</span>` : ""}
				${fnDelete ? veT`<div class="ve-ml-2">${CharacterSheetUiUtil.getBtnDelete({title: `Delete ${name}`, fnClick: fnDelete})}</div>` : null}
			</div>`,
		});
	}

	_getEleUses ({name, max, spent, fnSet}) {
		if (max <= this.constructor.MAX_RESOURCE_PIPS) {
			return CharacterSheetUiUtil.getPips({count: max, spent, title: `Use ${name}`, fnSet});
		}

		const ipt = CharacterSheetUiUtil.getIptInt({
			value: max - spent,
			min: 0,
			max,
			title: `Remaining ${name}`,
			clazz: "ve-w-40p",
			fnSet: value => fnSet(max - value),
		});
		return veT`<div class="ve-flex-v-center">${ipt}<span class="ve-ml-1">/ ${`${max}`.qq()}</span></div>`;
	}

	_update_conditions ({state}) {
		this._dispConditions.vee.empty();

		state.conditions
			.forEach(condition => {
				CharacterSheetUiUtil.getRow({
					name: Renderer.get().render(`{@condition ${condition.toTitleCase()}|${Parser.SRC_XPHB}}`),
					value: CharacterSheetUiUtil.getBtnDelete({
						title: `Remove ${condition.toTitleCase()}`,
						fnClick: () => this._comp.state.conditions = this._comp.state.conditions.filter(it => it !== condition),
					}),
				})
					.vee.appendTo(this._dispConditions);
			});
	}

	_getRowSources ({name, btns}) {
		const wrp = veT`<div class="ve-text-right"></div>`;
		btns.forEach((btn, i) => {
			if (i) wrp.append(", ");
			btn.vee.appendTo(wrp);
		});
		return veT`<div class="ve-charsheet__row ve-split-v-center ve-bb-1p">
			<div class="ve-mr-2">${name}</div>
			${wrp}
		</div>`;
	}

	_update_defenses (ctx) {
		const {derived} = ctx;
		this._dispDefenses.vee.empty();

		const getBtn = ({nameRow, text, fnGetSources}) => CharacterSheetUiSources.getBtn({ui: this._ui, ctx, name: `${nameRow}: ${text}`, text, fnGetSources});

		const getBtnsDefense = ({nameRow, types}) => types
			.flatMap(type => derived.defenses[type]
				.map(value => getBtn({nameRow, text: value.uppercaseFirst(), fnGetSources: ctx => ctx.derived.defenseSources[type]?.[value]})));

		const rows = [
			{name: "Resistances", btns: getBtnsDefense({nameRow: "Resistance", types: ["resist"]})},
			{name: "Immunities", btns: getBtnsDefense({nameRow: "Immunity", types: ["immune", "conditionImmune"]})},
			{name: "Vulnerabilities", btns: getBtnsDefense({nameRow: "Vulnerability", types: ["vulnerable"]})},
			{
				name: "Damage Reduction",
				btns: derived.damageReductions
					.filter(it => !it.source.isDisabled)
					.map(({text}) => getBtn({
						nameRow: "Damage Reduction",
						text,
						fnGetSources: ctx => ctx.derived.damageReductions.filter(it => it.text === text).map(it => ({...it.source, text: `${it.value}`})),
					})),
			},
			{
				name: "Senses",
				btns: derived.senses.map(({sense, text}) => getBtn({nameRow: "Sense", text, fnGetSources: ctx => ctx.derived.senses.find(it => it.sense === sense)?.sources})),
			},
		]
			.filter(it => it.btns.length);

		if (!rows.length) return CharacterSheetUiUtil.getMuted("None").vee.appendTo(this._dispDefenses);
		rows.forEach(row => this._getRowSources(row).vee.appendTo(this._dispDefenses));
	}

	_update_proficiencies (ctx) {
		const {grants} = ctx;
		this._dispProficiencies.vee.empty();

		Object.entries(this.constructor.PROF_TYPE_TO_DISPLAY)
			.forEach(([type, name]) => {
				const btns = grants.proficiencies
					.filter(it => it.type === type)
					.map(it => it.value)
					.unique()
					.map(value => {
						const text = this.constructor.getProficiencyDisplay(value);
						return CharacterSheetUiSources.getBtn({
							ui: this._ui,
							ctx,
							name: `${name}: ${text}`,
							text,
							fnGetSources: ctx => CharacterSheetUtil.getProficiencySourceMetas({grants: ctx.grants, type, values: [value]}),
						});
					});
				if (!btns.length) return CharacterSheetUiUtil.getRow({name, value: "-"}).vee.appendTo(this._dispProficiencies);
				this._getRowSources({name, btns}).vee.appendTo(this._dispProficiencies);
			});
	}

	static getProficiencyDisplay (value) {
		if (!value.startsWith("filter:")) return value.split("|")[0].toTitleCase();

		const properties = /property=([^|]+)/.exec(value)?.[1];
		const type = /type=([^|]+)/.exec(value)?.[1] || "weapon";
		return `${type.toTitleCase()}s${properties ? ` (${properties.split(";").map(it => it.toTitleCase()).join(" or ")})` : ""}`;
	}
}
