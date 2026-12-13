import {CharacterSheetUiModuleBase, CharacterSheetUiUtil} from "./charactersheet-ui-util.js";

export class CharacterSheetUiTabCharacter extends CharacterSheetUiModuleBase {
	static NAME = "Character";

	static DETAILS = [
		{key: "alignment", name: "Alignment"},
		{key: "deity", name: "Deity"},
		{key: "age", name: "Age"},
		{key: "height", name: "Height"},
		{key: "weight", name: "Weight"},
		{key: "portraitUrl", name: "Portrait URL"},
	];

	static TEXTS = [
		{key: "appearance", name: "Appearance"},
		{key: "personality", name: "Personality"},
		{key: "backstory", name: "Backstory"},
	];

	constructor ({isIncludeName = true, ...rest}) {
		super(rest);

		this._isIncludeName = isIncludeName;
	}

	render (parent) {
		this._imgPortrait = veT`<img class="ve-charsheet__portrait ve-hidden" alt="Portrait">`
			.vee.onn("error", () => this._imgPortrait.vee.hide());

		const rows = [
			this._isIncludeName
				? veT`<label class="ve-charsheet__row ve-flex-v-center ve-bb-1p ve-mb-0"><div class="ve-mr-2 ve-no-shrink ve-w-110p">Name</div>${ComponentUiUtil.getIptStr(this._comp, "name")}</label>`
				: null,
			...this.constructor.DETAILS
				.map(({key, name}) => veT`<label class="ve-charsheet__row ve-flex-v-center ve-bb-1p ve-mb-0">
					<div class="ve-mr-2 ve-no-shrink ve-w-110p">${name}</div>
					${CharacterSheetUiUtil.getIptObjectStr({comp: this._comp, prop: "details", key, title: name})}
				</label>`),
		]
			.filter(Boolean);

		const fieldDetails = CharacterSheetUiUtil.getField({
			title: "Details",
			clazz: "ve-no-shrink ve-mb-2",
			body: veT`<div class="ve-flex"><div class="ve-flex-col ve-grow ve-min-w-0">${rows}</div>${this._imgPortrait}</div>`,
		});

		const fieldsText = this.constructor.TEXTS
			.map(({key, name}) => CharacterSheetUiUtil.getField({
				title: name,
				clazz: "ve-charsheet__field--text ve-mb-2",
				clazzBody: "ve-grow",
				body: CharacterSheetUiUtil.getIptObjectStr({comp: this._comp, prop: "details", key, title: name, isTextarea: true}),
			}));

		veT`<div class="ve-flex-col ve-h-100 ve-overflow-y-auto">
			${fieldDetails}
			${fieldsText}
		</div>`
			.vee.appendTo(parent);
	}

	update ({state}) {
		this._doIfChanged({
			ident: "portrait",
			data: state.details.portraitUrl,
			fn: () => {
				const url = state.details.portraitUrl.trim();
				const isValid = /^https?:\/\//i.test(url);
				this._imgPortrait.vee.toggle(isValid);
				if (isValid) this._imgPortrait.src = url;
				else this._imgPortrait.removeAttribute("src");
			},
		});
	}
}
