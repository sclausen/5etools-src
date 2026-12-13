import {CharacterSheetBuilderStepAbilities} from "./charactersheet-builder-step-abilities.js";
import {CharacterSheetBuilderStepDetails} from "./charactersheet-builder-step-details.js";
import {
	CharacterSheetBuilderStepBackground,
	CharacterSheetBuilderStepClass,
	CharacterSheetBuilderStepSpecies,
} from "./charactersheet-builder-step-origin.js";
import {CharacterSheetBuilderStepSpells} from "./charactersheet-builder-step-spells.js";

export class CharacterSheetBuilder extends BaseComponent {
	static _CLASSES_STEPS = [
		CharacterSheetBuilderStepClass,
		CharacterSheetBuilderStepBackground,
		CharacterSheetBuilderStepSpecies,
		CharacterSheetBuilderStepAbilities,
		CharacterSheetBuilderStepSpells,
		CharacterSheetBuilderStepDetails,
	];

	constructor ({ui, fnDone}) {
		super();

		TabUiUtil.decorate(this, {isInitMeta: true});

		this._ui = ui;
		this._fnDone = fnDone;
		this._steps = this.constructor._CLASSES_STEPS.map(Cls => new Cls({ui}));
		this._tabMetas = [];
		this._wrpName = null;
	}

	render (parent) {
		const wrp = veT`<div class="ve-flex-col ve-min-h-0 ve-grow"></div>`.vee.appendTo(parent);

		const iptName = ComponentUiUtil.getIptStr(this._ui.comp, "name");
		this._wrpName = veT`<label class="ve-charsheet__choice ve-flex-v-center ve-no-shrink ve-mb-2">
			<div class="ve-bold ve-mr-3 ve-no-shrink ve-w-110p">Character Name</div>
			${iptName}
		</label>`
			.vee.appendTo(wrp);

		this._tabMetas = this._renderTabs(
			[
				...this._steps.map(step => new TabUiUtil.TabMeta({name: step.constructor.NAME, hasBorder: true})),
				new TabUiUtil.TabMeta({
					type: "buttons",
					isSplitStart: true,
					buttons: [
						{
							html: "Done",
							title: "View the Character Sheet",
							type: "primary",
							pFnClick: () => this._fnDone(),
						},
					],
				}),
			],
			{eleParent: wrp, additionalClassesWrpHeads: "ve-flex-wrap"},
		);

		this._steps.forEach((step, i) => step.render(this._tabMetas[i].wrpTab));
	}

	update (ctx) {
		this._wrpName.vee.toggleClass("ve-charsheet__choice--open", !ctx.state.name);

		this._steps
			.forEach((step, i) => {
				step.update(ctx);

				const cntOpen = step.getCntOpen(ctx);
				this._tabMetas[i].btnTab
					.vee.txt(`${step.constructor.NAME}${cntOpen ? ` (${cntOpen})` : ""}`)
					.vee.attr("title", cntOpen ? `${cntOpen} open ${cntOpen === 1 ? "choice" : "choices"}` : "");
			});
	}
}
