import {PROF_LEVEL__EXPERTISE, PROF_LEVEL__NONE, PROF_LEVEL__PROFICIENT} from "./charactersheet-consts.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";
import {CharacterSheetUiModuleBase, CharacterSheetUiUtil} from "./charactersheet-ui-util.js";
import {CharacterSheetUiValue} from "./charactersheet-ui-value.js";

export class CharacterSheetUiAbilities extends CharacterSheetUiModuleBase {
	static _PROF_LEVEL_TO_DISPLAY = {
		[PROF_LEVEL__NONE]: "Not proficient",
		[PROF_LEVEL__PROFICIENT]: "Proficient",
		[PROF_LEVEL__EXPERTISE]: "Expertise",
	};

	constructor (...args) {
		super(...args);

		this._fnsUpdate = [];
	}

	render (parent) {
		Parser.ABIL_ABVS.forEach(ab => this._render_ability({parent, ab}));
	}

	_render_ability ({parent, ab}) {
		const name = Parser.attAbvToFull(ab);

		const dispMod = veT`<div class="ve-charsheet__value--large"></div>`;
		const {ele: eleScore, update: updateScore} = CharacterSheetUiValue.getEle({
			ui: this._ui,
			name: `${name} Score`,
			fnGetValue: ctx => ctx.derived.abilities[ab].score,
			clazz: "ve-charsheet__ability-score",
		});

		const {ele: eleRoller, update: updateRoller} = CharacterSheetUiUtil.getRollerD20({name: `${name} Check`, display: ab.toUpperCase()});

		this._fnsUpdate.push(
			updateScore,
			ctx => {
				const {mod} = ctx.derived.abilities[ab];
				dispMod.vee.txt(UiUtil.intToBonus(mod));
				updateRoller(mod);
			},
		);

		const rows = [
			this._getRow({group: "save", key: ab, name: "Saving Throw", nameValue: `${name} Saving Throw`, prop: "saves"}),
			...Object.entries(Parser.SKILL_TO_ATB_ABV)
				.filter(([, abSkill]) => abSkill === ab)
				.map(([skill]) => this._getRow({group: "skill", key: skill, name: skill.toTitleCase(), nameValue: skill.toTitleCase(), prop: "skills"})),
		];

		veT`<div class="ve-charsheet__field ve-b-1p ve-charsheet__ability">
			<div class="ve-flex-col ve-flex-h-center ve-text-center">
				<div class="ve-small">${eleRoller}</div>
				${dispMod}
				${eleScore}
			</div>
			<div class="ve-flex-col ve-min-w-0">${rows}</div>
		</div>`
			.vee.appendTo(parent);
	}

	_getRow ({group, key, name, nameValue, prop}) {
		const fnGetValue = ctx => ctx.derived[prop][key];

		let value = null;
		const btnProf = veT`<button class="ve-ui-prof__btn-cycle ve-mr-2"></button>`
			.vee.onn("click", () => {
				const nxt = (value.profLevel + 1) % (PROF_LEVEL__EXPERTISE + 1);
				this._comp.setObjectValue("proficiencyOverrides", CharacterSheetUtil.getTarget({group, key}), nxt === value.profLevelBase ? null : nxt);
			});

		const dispOverridden = veT`<span class="ve-bold" title="Proficiency changed by hand">*</span>`;

		const {ele: eleRoller, update: updateRoller} = CharacterSheetUiUtil.getRollerD20({name: nameValue, display: name});

		const {ele, update} = CharacterSheetUiValue.getEle({ui: this._ui, name: nameValue, fnGetValue, fnFormat: UiUtil.intToBonus});

		this._fnsUpdate.push(
			update,
			ctx => {
				value = fnGetValue(ctx);
				updateRoller(value.total);
				const ptSource = value.isProfOverridden ? "set by hand" : value.profSources.join(", ");
				const title = `${nameValue}: ${this.constructor._PROF_LEVEL_TO_DISPLAY[value.profLevel]}${ptSource ? ` (${ptSource})` : ""}. Click to change.`;
				btnProf
					.vee.attr("title", title)
					.vee.attr("aria-label", title)
					.vee.attr("data-state", value.profLevel);
				dispOverridden.vee.toggle(value.isProfOverridden);
			},
		);

		return veT`<div class="ve-charsheet__skill ve-flex-v-center">
			${btnProf}
			<div class="ve-grow ve-min-w-0 ${group === "save" ? "ve-italic" : ""}">${eleRoller}${dispOverridden}</div>
			${ele}
		</div>`;
	}

	update (ctx) {
		this._fnsUpdate.forEach(fn => fn(ctx));
	}
}
