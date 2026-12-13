import {MAX_DEATH_SAVES, MAX_EXHAUSTION} from "./charactersheet-consts.js";
import {CharacterSheetUiModuleBase, CharacterSheetUiUtil} from "./charactersheet-ui-util.js";
import {CharacterSheetUiValue} from "./charactersheet-ui-value.js";

export class CharacterSheetUiHeader extends CharacterSheetUiModuleBase {
	constructor (...args) {
		super(...args);

		this._values = [];
	}

	_getValue ({name, prop, fnFormat, clazz = "ve-charsheet__value--large"}) {
		const meta = CharacterSheetUiValue.getEle({
			ui: this._ui,
			name,
			fnGetValue: ctx => ctx.derived[prop],
			fnFormat,
			clazz,
		});
		this._values.push(meta);
		return meta.ele;
	}

	_getBox ({title, body, footer = null, clazz = ""}) {
		return veT`<div class="ve-charsheet__field ve-b-1p ve-charsheet__box ve-flex-col ve-flex-vh-center ve-text-center ${clazz}">
			<div class="ve-muted ve-small">${title}</div>
			${body}
			${footer}
		</div>`;
	}

	render (parent) {
		this._dispName = veT`<div class="ve-charsheet__name ve-dnd-font ve-font-size-24p"></div>`;
		this._dispOrigin = veT`<div></div>`;
		const iptXp = ComponentUiUtil.getIptInt(this._comp, "xp", 0, {min: 0, fallbackOnNaN: 0})
			.vee.addClass("ve-w-70p")
			.vee.attr("aria-label", "Experience Points");

		this._dispShield = veT`<div class="ve-muted ve-small"></div>`;
		this._dispHp = veT`<div></div>`;
		this._dispHitDice = veT`<div class="ve-flex-vh-center"></div>`;
		this._dispHitDiceFaces = veT`<div class="ve-muted ve-small"></div>`;
		this._dispDeathSaves = veT`<div></div>`;
		this._dispProficiencyBonus = veT`<div class="ve-charsheet__value--large"></div>`;
		this._dispSize = veT`<div class="ve-charsheet__value--large"></div>`;
		this._dispSpeedsOther = veT`<div class="ve-muted ve-small"></div>`;
		this._dispInspiration = veT`<div></div>`;
		this._dispExhaustion = veT`<div></div>`;
		this._dispHpTemp = veT`<div></div>`;

		const iptHpTemp = ComponentUiUtil.getIptInt(this._comp, "hpTemp", 0, {min: 0, fallbackOnNaN: 0})
			.vee.removeClass("ve-text-right")
			.vee.addClass("ve-text-center")
			.vee.addClass("ve-charsheet__ipt-large")
			.vee.attr("aria-label", "Temporary Hit Points");

		veT`<div class="ve-charsheet__header-main ve-mb-2">
			<div class="ve-charsheet__field ve-b-1p ve-flex-col">
				${this._dispName}
				${this._dispOrigin}
				<label class="ve-flex-v-center ve-mb-0"><div class="ve-muted ve-small ve-mr-1">XP</div>${iptXp}</label>
			</div>
			${this._getBox({title: "Armor Class", body: this._getValue({name: "Armor Class", prop: "ac"}), footer: this._dispShield})}
			<div class="ve-charsheet__field ve-b-1p ve-charsheet__hit-points ve-text-center">
				<div><div class="ve-muted ve-small">Hit Points</div>${this._dispHp}</div>
				<div><div class="ve-muted ve-small">Maximum</div>${this._getValue({name: "Hit Point Maximum", prop: "hpMax"})}</div>
				<div><div class="ve-muted ve-small">Temporary</div>${iptHpTemp}</div>
			</div>
			${this._getBox({title: "Hit Dice", body: this._dispHitDice, footer: this._dispHitDiceFaces})}
			${this._getBox({title: "Death Saves", body: this._dispDeathSaves})}
		</div>`
			.vee.appendTo(parent);

		veT`<div class="ve-charsheet__header-sub ve-mb-2">
			${this._getBox({title: "Proficiency", body: this._dispProficiencyBonus})}
			${this._getBox({title: "Initiative", body: this._getValue({name: "Initiative", prop: "initiative", fnFormat: UiUtil.intToBonus})})}
			${this._getBox({title: "Speed", body: this._getValue({name: "Speed", prop: "speed", fnFormat: it => `${it} ft.`}), footer: this._dispSpeedsOther})}
			${this._getBox({title: "Size", body: this._dispSize})}
			${this._getBox({title: "Passive Perception", body: this._getValue({name: "Passive Perception", prop: "passivePerception"})})}
			${this._getBox({title: "Heroic Inspiration", body: this._dispInspiration})}
			${this._getBox({title: "Exhaustion", body: this._dispExhaustion})}
		</div>`
			.vee.appendTo(parent);
	}

	update (ctx) {
		const {state, resolved, derived, grants} = ctx;

		this._values.forEach(it => it.update(ctx));

		this._dispName.vee.txt(state.name || "Unnamed Character");

		this._doIfChanged({
			ident: "origin",
			data: [state.levels, state.refBackground, state.refSpecies],
			fn: () => {
				const links = [
					{ref: state.levels[0]?.entity.ref, ent: resolved.cls, suffix: ` ${state.levels.length}`},
					{ref: state.refSpecies, ent: resolved.species},
					{ref: state.refBackground, ent: resolved.background},
				]
					.filter(it => it.ref);

				this._dispOrigin.vee.empty();
				if (!links.length) return CharacterSheetUiUtil.getMuted("No class, species, or background selected").vee.appendTo(this._dispOrigin);
				links.forEach(({ref, ent, suffix = ""}, i) => {
					veT`<span>${i ? ", " : ""}${CharacterSheetUiUtil.getLink({ref, ent})}${suffix}</span>`.vee.appendTo(this._dispOrigin);
				});
			},
		});

		this._doIfChanged({
			ident: "shield",
			data: state.inventory,
			fn: () => this._update_shield(ctx),
		});

		this._doIfChanged({
			ident: "hp",
			data: [derived.hpCurrent, derived.hpMax.total],
			fn: () => {
				this._dispHp
					.vee.empty()
					.vee.appends(CharacterSheetUiUtil.getIptInt({
						value: derived.hpCurrent,
						min: 0,
						max: Math.max(0, derived.hpMax.total),
						title: "Current Hit Points. Enter e.g. -3 or +5 to adjust.",
						clazz: "ve-charsheet__ipt-large",
						fnSet: value => this._comp.state.hpCurrent = value >= derived.hpMax.total ? null : value,
					}));
			},
		});

		this._doIfChanged({
			ident: "hitDice",
			data: [state.hitDiceSpent, derived.level],
			fn: () => {
				const remaining = Math.max(0, derived.level - state.hitDiceSpent);
				this._dispHitDice
					.vee.empty()
					.vee.appends(CharacterSheetUiUtil.getIptInt({
						value: remaining,
						min: 0,
						max: derived.level,
						title: "Remaining Hit Dice",
						clazz: "ve-charsheet__ipt-large",
						fnSet: value => this._comp.state.hitDiceSpent = derived.level - value,
					}))
					.vee.appends(veT`<div class="ve-charsheet__value--large">/ ${derived.level}</div>`);
			},
		});
		this._dispHitDiceFaces.vee.txt(derived.hitDiceFaces ? `d${derived.hitDiceFaces}` : "");

		this._doIfChanged({
			ident: "deathSaves",
			data: [state.deathSavesSuccess, state.deathSavesFailure],
			fn: () => {
				this._dispDeathSaves.vee.empty();
				[
					{name: "Success", prop: "deathSavesSuccess"},
					{name: "Failure", prop: "deathSavesFailure"},
				]
					.forEach(({name, prop}) => {
						veT`<div class="ve-split-v-center ve-flex-wrap"><div class="ve-small ve-mr-2">${name}</div>${CharacterSheetUiUtil.getPips({
							count: MAX_DEATH_SAVES,
							spent: state[prop],
							title: `Death Save ${name}`,
							fnSet: value => this._comp.state[prop] = value,
						})}</div>`
							.vee.appendTo(this._dispDeathSaves);
					});
			},
		});

		this._dispProficiencyBonus.vee.txt(UiUtil.intToBonus(derived.proficiencyBonus));
		this._dispSize.vee.txt(grants.size ? Parser.sizeAbvToFull(grants.size) : "-");
		this._dispSpeedsOther.vee.txt(derived.speedsOther.join(", "));

		this._doIfChanged({
			ident: "inspiration",
			data: state.hasInspiration,
			fn: () => this._dispInspiration
				.vee.empty()
				.vee.appends(CharacterSheetUiUtil.getPips({
					count: 1,
					spent: state.hasInspiration ? 1 : 0,
					title: "Heroic Inspiration",
					fnSet: value => this._comp.state.hasInspiration = !!value,
				})),
		});

		this._doIfChanged({
			ident: "exhaustion",
			data: state.exhaustion,
			fn: () => this._dispExhaustion
				.vee.empty()
				.vee.appends(CharacterSheetUiUtil.getPips({
					count: MAX_EXHAUSTION,
					spent: state.exhaustion,
					title: "Exhaustion",
					fnSet: value => this._comp.state.exhaustion = value,
				})),
		});
	}

	_update_shield ({state, resolved}) {
		const shield = state.inventory
			.find(({id}) => resolved.items[id]?.type && DataUtil.itemType.unpackUid(resolved.items[id].type).abbreviation === Parser.ITM_TYP_ABV__SHIELD);

		this._dispShield.vee.empty();
		if (!shield) return;

		veT`<div class="ve-flex-vh-center">${CharacterSheetUiUtil.getPips({
			count: 1,
			spent: shield.entity.isEquipped ? 1 : 0,
			title: "Use Shield",
			fnSet: value => this._comp.updateCollectionItem("inventory", shield.id, {isEquipped: !!value}),
		})}<span>Shield</span></div>`
			.vee.appendTo(this._dispShield);
	}
}
