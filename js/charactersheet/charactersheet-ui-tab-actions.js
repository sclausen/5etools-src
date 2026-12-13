import {RECHARGE__NONE, RECHARGE__REST_LONG, RECHARGE__REST_SHORT, RECHARGES} from "./charactersheet-consts.js";
import {CharacterSheetUiModuleBase, CharacterSheetUiUtil} from "./charactersheet-ui-util.js";
import {CharacterSheetUiValue} from "./charactersheet-ui-value.js";

export class CharacterSheetUiTabActions extends CharacterSheetUiModuleBase {
	static NAME = "Actions";

	static _MAX_RESOURCE_PIPS = 10;

	static _RECHARGE_TO_DISPLAY = {
		[RECHARGE__REST_SHORT]: "Short Rest",
		[RECHARGE__REST_LONG]: "Long Rest",
		[RECHARGE__NONE]: "No Recharge",
	};

	static _PROF_TYPE_TO_DISPLAY = {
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
		this._dispResources = veT`<div></div>`;
		this._dispConditions = veT`<div></div>`;
		this._dispDefenses = veT`<div></div>`;
		this._dispProficiencies = veT`<div></div>`;

		const iptConcentration = ComponentUiUtil.getIptStr(this._comp, "concentration", {placeholder: "None"})
			.vee.attr("aria-label", "Concentrating on");

		const btnAddResource = CharacterSheetUiUtil.getBtnAdd({title: "Add Resource", fnClick: () => this._pHandleClick_addResource()});
		const btnAddCondition = CharacterSheetUiUtil.getBtnAdd({title: "Add Condition", fnClick: () => this._pHandleClick_addCondition()});

		const bodyConditions = veT`<div>
			<label class="ve-charsheet__row ve-split-v-center ve-bb-1p ve-mb-0"><div class="ve-mr-2 ve-no-wrap">Concentrating on</div>${iptConcentration}</label>
			${this._dispConditions}
		</div>`;

		veT`<div class="ve-flex-col ve-h-100 ve-overflow-y-auto">
			${CharacterSheetUiUtil.getField({title: "Weapons & Damage Cantrips", body: this._dispAttacks, clazz: "ve-mb-2 ve-no-shrink"})}
			<div class="ve-charsheet__columns">
				${CharacterSheetUiUtil.getField({title: "Resources", body: this._dispResources, controls: btnAddResource})}
				${CharacterSheetUiUtil.getField({title: "Conditions", body: bodyConditions, controls: btnAddCondition})}
				${CharacterSheetUiUtil.getField({title: "Defenses & Senses", body: this._dispDefenses})}
				${CharacterSheetUiUtil.getField({title: "Proficiencies & Training", body: this._dispProficiencies})}
			</div>
		</div>`
			.vee.appendTo(parent);
	}

	async _pHandleClick_addResource () {
		const name = await InputUiUtil.pGetUserString({title: "Resource Name"});
		if (!name?.trim()) return;
		const max = await InputUiUtil.pGetUserNumber({title: "Maximum Uses", min: 1, max: 100, int: true, default: 1});
		if (max == null) return;
		const recharge = await InputUiUtil.pGetUserEnum({
			title: "Recharge",
			values: RECHARGES,
			fnDisplay: it => this.constructor._RECHARGE_TO_DISPLAY[it],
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

		this._doIfChanged({
			ident: "attacks",
			data: [derived.weapons.map(it => [it.id, it.name, it.damageDice, it.profLevel, it.isMasteryActive]), this._getCantrips(ctx).map(it => [it.uid, it.sourceKey]), derived.level],
			fn: () => this._update_attacks(ctx),
		});
		this._fnsUpdateAttacks.forEach(fn => fn(ctx));

		this._doIfChanged({ident: "resources", data: state.resources, fn: () => this._update_resources(ctx)});
		this._doIfChanged({ident: "conditions", data: state.conditions, fn: () => this._update_conditions(ctx)});
		this._doIfChanged({ident: "defenses", data: [derived.defenses, derived.senses], fn: () => this._update_defenses(ctx)});
		this._doIfChanged({ident: "proficiencies", data: grants.proficiencies, fn: () => this._update_proficiencies(ctx)});
	}

	_getCantrips ({spells}) {
		return spells
			.filter(it => it.ent?.level === 0 && it.ent.damageInflict?.length);
	}

	_update_attacks (ctx) {
		this._fnsUpdateAttacks = [];
		this._dispAttacks.vee.empty();

		const cantrips = this._getCantrips(ctx);
		if (!ctx.derived.weapons.length && !cantrips.length) {
			return CharacterSheetUiUtil.getMuted("Equip a weapon in the inventory to list it here.").vee.appendTo(this._dispAttacks);
		}

		const rows = [
			...ctx.derived.weapons.map(weapon => this._getRowWeapon({ctx, weapon})),
			...cantrips.map(spellMeta => this._getRowCantrip({ctx, spellMeta})),
		];

		veT`<table class="ve-charsheet__table ve-w-100 stripe-even-table">
			<thead><tr><th>Name</th><th>Attack/DC</th><th>Damage</th><th>Range</th><th>Notes</th></tr></thead>
			<tbody>${rows}</tbody>
		</table>`
			.vee.appendTo(this._dispAttacks);
	}

	_getRowWeapon ({ctx, weapon}) {
		const getWeapon = ctx => ctx.derived.weapons.find(it => it.id === weapon.id);
		const dispAttack = veT`<span class="ve-mr-1"></span>`;
		const dispDamage = veT`<span class="ve-mr-1"></span>`;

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
					.join(" / "));
			},
		);

		const notes = [
			weapon.profLevel ? null : `<span title="You are not proficient with this weapon">Not proficient</span>`,
			weapon.mastery ? `<span class="${weapon.isMasteryActive ? "" : "ve-muted"}" title="Mastery property${weapon.isMasteryActive ? "" : " (not chosen)"}">${weapon.mastery}</span>` : null,
		]
			.filter(Boolean)
			.join(", ");

		return veT`<tr>
			<td>${CharacterSheetUiUtil.getLink({ref: ctx.state.inventory.find(it => it.id === weapon.id).entity.ref, ent: ctx.resolved.items[weapon.id]})}</td>
			<td><div class="ve-flex-v-center">${dispAttack}${eleAttack}</div></td>
			<td><div class="ve-flex-v-center">${dispDamage}${eleDamage}<span class="ve-ml-1">${weapon.damageType ? Parser.dmgTypeToFull(weapon.damageType).toTitleCase() : ""}</span></div></td>
			<td>${weapon.range}</td>
			<td>${notes}</td>
		</tr>`;
	}

	static _getCantripDamage ({ent, level}) {
		return [ent.scalingLevelDice]
			.flat()
			.filter(Boolean)
			.map(({scaling}) => {
				const lvl = Math.max(...Object.keys(scaling).map(Number).filter(it => it <= Math.max(1, level)));
				return scaling[lvl];
			})
			.filter(Boolean);
	}

	_getRowCantrip ({ctx, spellMeta}) {
		const {ent, ref, sourceKey} = spellMeta;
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

		const damage = this.constructor._getCantripDamage({ent, level: ctx.derived.level})
			.map(dice => Renderer.get().render(`{@damage ${dice}||${ent.name}}`))
			.join(" or ");

		return veT`<tr>
			<td>${CharacterSheetUiUtil.getLink({ref, ent})}</td>
			<td>${dispAttack}</td>
			<td>${damage} ${ent.damageInflict.map(it => it.toTitleCase()).join("/")}</td>
			<td>${Parser.spRangeToFull(ent.range)}</td>
			<td>Cantrip</td>
		</tr>`;
	}

	/* -------------------------------------------- */

	_update_resources ({state}) {
		this._dispResources.vee.empty();
		if (!state.resources.length) return CharacterSheetUiUtil.getMuted("None").vee.appendTo(this._dispResources);

		state.resources
			.forEach(({id, entity}) => {
				const eleUses = this._getEleUses({id, entity});
				CharacterSheetUiUtil.getRow({
					name: entity.name.qq(),
					title: this.constructor._RECHARGE_TO_DISPLAY[entity.recharge],
					value: veT`<div class="ve-flex-v-center">
						${eleUses}
						<span class="ve-muted ve-small ve-mx-2">${this.constructor._RECHARGE_TO_DISPLAY[entity.recharge]}</span>
						${CharacterSheetUiUtil.getBtnDelete({title: `Delete ${entity.name}`, fnClick: () => this._comp.removeCollectionItem("resources", id)})}
					</div>`,
				})
					.vee.appendTo(this._dispResources);
			});
	}

	_getEleUses ({id, entity}) {
		const fnSet = spent => this._comp.updateCollectionItem("resources", id, {spent});

		if (entity.max <= this.constructor._MAX_RESOURCE_PIPS) {
			return CharacterSheetUiUtil.getPips({count: entity.max, spent: entity.spent, title: `Use ${entity.name}`, fnSet});
		}

		const ipt = CharacterSheetUiUtil.getIptInt({
			value: entity.max - entity.spent,
			min: 0,
			max: entity.max,
			title: `Remaining ${entity.name}`,
			clazz: "ve-w-40p",
			fnSet: value => fnSet(entity.max - value),
		});
		return veT`<div class="ve-flex-v-center">${ipt}<span class="ve-ml-1">/ ${`${entity.max}`.qq()}</span></div>`;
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

	_update_defenses ({derived}) {
		this._dispDefenses.vee.empty();

		const rows = [
			{name: "Resistances", values: derived.defenses.resist},
			{name: "Immunities", values: [...derived.defenses.immune, ...derived.defenses.conditionImmune]},
			{name: "Vulnerabilities", values: derived.defenses.vulnerable},
			{name: "Senses", values: derived.senses},
		]
			.filter(it => it.values.length);

		if (!rows.length) return CharacterSheetUiUtil.getMuted("None").vee.appendTo(this._dispDefenses);
		rows.forEach(({name, values}) => CharacterSheetUiUtil.getRow({name, value: values.map(it => it.uppercaseFirst()).join(", ").qq()}).vee.appendTo(this._dispDefenses));
	}

	_update_proficiencies ({grants}) {
		this._dispProficiencies.vee.empty();

		Object.entries(this.constructor._PROF_TYPE_TO_DISPLAY)
			.forEach(([type, name]) => {
				const values = grants.proficiencies
					.filter(it => it.type === type)
					.map(it => this._getProficiencyDisplay(it.value))
					.unique();
				CharacterSheetUiUtil.getRow({name, value: values.length ? values.join(", ").qq() : "-"}).vee.appendTo(this._dispProficiencies);
			});
	}

	_getProficiencyDisplay (value) {
		if (!value.startsWith("filter:")) return value.split("|")[0].toTitleCase();

		const properties = /property=([^|]+)/.exec(value)?.[1];
		const type = /type=([^|]+)/.exec(value)?.[1] || "weapon";
		return `${type.toTitleCase()}s${properties ? ` (${properties.split(";").map(it => it.toTitleCase()).join(" or ")})` : ""}`;
	}
}
