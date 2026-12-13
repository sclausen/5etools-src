import {ORIGIN__CLASS} from "./charactersheet-consts.js";
import {CharacterSheetBuilderChoices, CharacterSheetBuilderStepBase} from "./charactersheet-builder-choices.js";
import {CharacterSheetUiTabSpells} from "./charactersheet-ui-tab-spells.js";
import {CharacterSheetUiUtil} from "./charactersheet-ui-util.js";

export class CharacterSheetBuilderStepSpells extends CharacterSheetBuilderStepBase {
	static NAME = "Spells";

	constructor (...args) {
		super(...args);

		this._choices = new CharacterSheetBuilderChoices({
			ui: this._ui,
			fnFilter: choice => CharacterSheetBuilderChoices.isSpellChoice(choice),
		});
	}

	_getClassGroups (ctx) {
		const {cls} = ctx.resolved;
		if (!cls?.spellcastingAbility) return [];

		const {cantrips, prepared} = CharacterSheetUiTabSpells.getCounts(ctx);
		const maxSlotLevel = Math.max(ctx.derived.slots.findLastIndex(Boolean) + 1, ctx.derived.pactSlots?.level || 0);
		const spellsClass = ctx.spells.filter(it => !it.isGranted && it.sourceKey === ORIGIN__CLASS);

		return [
			{
				name: `${cls.name} Cantrips`,
				count: cantrips,
				filterExpression: `level=0|class=${cls.name}`,
				spells: spellsClass.filter(it => it.ent?.level === 0),
			},
			{
				name: `${cls.name} Spells`,
				count: prepared,
				filterExpression: `level=${[...new Array(Math.max(1, maxSlotLevel))].map((_, i) => i + 1).join(";")}|class=${cls.name}`,
				spells: spellsClass.filter(it => it.ent?.level !== 0),
			},
		]
			.filter(it => it.count.max || it.spells.length);
	}

	getCntOpen (ctx) {
		return this._getClassGroups(ctx).filter(({count}) => count.max != null && count.current < count.max).length
			+ this._choices.getCntOpen(ctx);
	}

	render (parent) {
		const wrp = this._getWrpStep(parent);
		this._dispNone = CharacterSheetUiUtil.getMuted("Your choices so far do not grant any spells.").vee.appendTo(wrp);
		this._dispClass = veT`<div></div>`.vee.appendTo(wrp);
		this._choices.render(wrp);
	}

	update (ctx) {
		const groups = this._getClassGroups(ctx);
		this._dispNone.vee.toggle(!groups.length && !ctx.grants.choices.some(it => CharacterSheetBuilderChoices.isSpellChoice(it)));

		this._doIfChanged({
			ident: "class",
			data: groups.map(({name, count, spells}) => [name, count, spells.map(it => it.id)]),
			fn: () => {
				this._dispClass.vee.empty();
				groups.forEach(group => this._getEleGroup(group).vee.appendTo(this._dispClass));
			},
		});

		this._choices.update(ctx);
	}

	_getEleGroup ({name, count, filterExpression, spells}) {
		const chips = spells
			.map(({id, ref, ent}) => {
				const spellName = (ent?.name || ref.name).qq();
				return veT`<button class="ve-btn ve-btn-xs ve-btn-default ve-active ve-mr-1 ve-mb-1" title="Remove ${spellName}">${spellName} <span class="glyphicon glyphicon-remove"></span></button>`
					.vee.onn("click", () => this._comp.removeCollectionItem("spells", id));
			});

		const btnAdd = veT`<button class="ve-btn ve-btn-xs ve-btn-primary ve-mb-1">Choose...</button>`
			.vee.onn("click", async () => {
				const comp = this._comp;
				const refs = await this._ui.pickers.pGetUserSpells({filterExpression});
				CharacterSheetUiTabSpells.doAddSpells({comp, refs, sourceKey: ORIGIN__CLASS});
			});

		return veT`<div class="ve-charsheet__choice ve-mb-2 ${count.max != null && count.current < count.max ? "ve-charsheet__choice--open" : ""}">
			<div class="ve-flex-v-center ve-mb-1">
				<div class="ve-bold ve-mr-2">${name.qq()}</div>
				<div class="ve-muted ve-small">${CharacterSheetUiTabSpells.getCountDisplay(count)}</div>
			</div>
			<div class="ve-flex ve-flex-wrap">${chips}${btnAdd}</div>
		</div>`;
	}
}
