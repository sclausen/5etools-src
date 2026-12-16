import {CharacterSheetBuilderChoices} from "./charactersheet-builder-choices.js";
import {CharacterSheetBuilderClassSpells} from "./charactersheet-builder-classspells.js";
import {CharacterSheetComponent} from "./charactersheet-component.js";
import {CharacterSheetLevels} from "./charactersheet-levels.js";
import {CharacterSheetPlay} from "./charactersheet-play.js";
import {CharacterSheetUiFocus} from "./charactersheet-ui-focus.js";
import {CharacterSheetUiTabFeatures} from "./charactersheet-ui-tab-features.js";
import {CharacterSheetUiUtil} from "./charactersheet-ui-util.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";

class _CharacterSheetLevelUpModal {
	static _PROPS_DRAFT = ["levels", "choices", "spells", "modifiers"];

	constructor ({ui}) {
		this._uiSheet = ui;
		this._compSheet = ui.comp;
		this._ctxPrev = ui.ctx;

		this._comp = new CharacterSheetComponent();
		this._comp.setStateFrom({state: MiscUtil.copyFast(this._ctxPrev.state)}, true);

		this._ctx = null;
		this._updateToken = 0;
		this._isClosed = false;
		this._isRolling = false;
		this._hashFeatures = null;
		this._hashModifiers = null;

		const that = this;
		this._uiDraft = {
			get comp () { return that._comp; },
			get ctx () { return that._ctx; },
			get pickers () { return ui.pickers; },
			get dataManager () { return ui.dataManager; },
		};

		const choicesPrev = this._ctxPrev.grants.choices.mergeMap(({key, count}) => ({[key]: count}));
		const isNew = choice => !(choice.count <= choicesPrev[choice.key]);

		this._choices = new CharacterSheetBuilderChoices({ui: this._uiDraft, fnFilter: choice => isNew(choice) && !CharacterSheetBuilderChoices.isSpellChoice(choice)});
		this._choicesSpell = new CharacterSheetBuilderChoices({ui: this._uiDraft, fnFilter: choice => isNew(choice) && CharacterSheetBuilderChoices.isSpellChoice(choice)});
		this._classSpells = new CharacterSheetBuilderClassSpells({ui: this._uiDraft, fnFilter: ({classHash}) => classHash === this._getLevelMeta().hash});
	}

	_getLevelMeta () { return CharacterSheetLevels.getLevelMetas(this._ctx.state).at(-1); }

	_setClass (ref) {
		const {state} = this._ctxPrev;
		this._comp.assign({
			...CharacterSheetLevels.getAdded({state, ref}),
			choices: MiscUtil.copyFast(state.choices),
			spells: MiscUtil.copyFast(state.spells),
		});
	}

	/* -------------------------------------------- */

	show () {
		this._setClass(this._ctxPrev.state.levels.at(-1).entity.ref);

		const {eleModalInner, doClose} = UiUtil.getShowModal({
			title: `Level Up: Level ${this._comp.state.levels.length}`,
			zIndex: VeCt.Z_INDEX_BENEATH_HOVER,
			isUncappedHeight: true,
			isHeight100: true,
			isWidth100: true,
			cbClose: () => this._isClosed = true,
		});

		this._dispClass = veT`<div></div>`;
		this._dispHp = veT`<div></div>`;
		this._dispChoices = veT`<div></div>`;
		this._dispSpells = veT`<div></div>`;
		this._dispModifiers = veT`<div></div>`;
		this._dispFeatures = veT`<div></div>`;

		const getField = ({title, body}) => CharacterSheetUiUtil.getField({title, body, clazz: "ve-no-shrink ve-mb-2"});
		this._fieldChoices = getField({title: "Choices", body: this._dispChoices});
		this._fieldSpells = getField({title: "Spells", body: this._dispSpells});
		this._fieldModifiers = getField({title: "Active Modifiers", body: this._dispModifiers});
		this._fieldFeatures = getField({title: "New Features", body: this._dispFeatures});

		this._btnFinish = veT`<button class="ve-btn ve-btn-primary ve-mr-2" disabled>Finish Level Up</button>`
			.vee.onn("click", () => {
				this._compSheet.assign(this.constructor._PROPS_DRAFT.mergeMap(prop => ({[prop]: MiscUtil.copyFast(this._comp.state[prop])})));
				doClose(true);
			});
		const btnCancel = veT`<button class="ve-btn ve-btn-default">Cancel</button>`
			.vee.onn("click", () => doClose(false));

		veT(eleModalInner)`
			<div class="ve-flex-col ve-grow ve-min-h-0 ve-overflow-y-auto">
				${getField({title: "Class", body: this._dispClass})}
				${getField({title: "Hit Points", body: this._dispHp})}
				${this._fieldChoices}
				${this._fieldSpells}
				${this._fieldModifiers}
				${this._fieldFeatures}
			</div>
			<div class="ve-flex-v-center ve-flex-h-right ve-no-shrink ve-py-1 ve-mt-2">${this._btnFinish}${btnCancel}</div>
		`;

		this._choices.render(this._dispChoices);
		this._classSpells.render(this._dispSpells);
		this._choicesSpell.render(this._dispSpells);

		const doUpdateDebounced = MiscUtil.debounce(() => this._pDoUpdate().then(null), 10);
		this._comp.addHookAllBase(() => doUpdateDebounced());
		this._pDoUpdate().then(null);
	}

	/* -------------------------------------------- */

	async _pDoUpdate () {
		const token = ++this._updateToken;
		const ctx = await this._uiSheet.pGetCtx(this._comp);
		if (this._isClosed || token !== this._updateToken) return;

		const pruned = CharacterSheetPlay.getPruned({state: this._comp.state, ctx, meta: this._comp.pruneMeta});
		this._comp.pruneMeta = null;
		if (pruned) return this._comp.assign(pruned);
		this._ctx = ctx;

		CharacterSheetUiFocus.doKeepFocus(() => this._update());
	}

	_update () {
		const {_ctx: ctx} = this;

		this._update_class();
		this._update_hp();
		this._update_modifiers();
		this._update_features();

		this._choices.update(ctx);
		this._classSpells.update(ctx);
		this._choicesSpell.update(ctx);

		this._fieldChoices.vee.toggle(!this._choices.isEmpty(ctx));
		this._fieldSpells.vee.toggle(!this._classSpells.isEmpty(ctx) || !this._choicesSpell.isEmpty(ctx));

		const cntOpen = this._choices.getCntOpen(ctx) + this._classSpells.getCntOpen(ctx) + this._choicesSpell.getCntOpen(ctx);
		this._btnFinish
			.vee.txt(`Finish Level Up${cntOpen ? ` (${cntOpen} open)` : ""}`)
			.vee.attr("title", cntOpen ? "You can make open choices later, using Edit." : "")
			.vee.prop("disabled", false);
	}

	_getClassMeta () {
		const {hash} = this._getLevelMeta();
		return this._ctx.grants.classes.find(it => it.hash === hash);
	}

	_update_class () {
		const {hash, classLevel} = this._getLevelMeta();
		const metasPrev = this._ctxPrev.grants.classes;

		const btns = metasPrev
			.map(({hash: hashPrev, ref, ent, level}) => veT`<button class="ve-btn ve-btn-xs ve-btn-default ve-mr-1 ve-mb-1 ${hashPrev === hash ? "ve-active" : ""}" aria-pressed="${hashPrev === hash}">${(ent?.name ?? ref.name).qq()} ${level} to ${level + 1}</button>`
				.vee.onn("click", () => {
					if (hashPrev !== hash) this._setClass(ref);
				}));

		const isOther = !metasPrev.some(it => it.hash === hash);
		const metaOther = isOther ? this._getClassMeta() : null;
		const btnOther = veT`<button class="ve-btn ve-btn-xs ${isOther ? "ve-btn-default ve-active" : "ve-btn-primary"} ve-mb-1">${isOther ? `${(metaOther.ent?.name ?? metaOther.ref.name).qq()} ${classLevel}` : "Other Class..."}</button>`
			.vee.onn("click", async () => {
				const ref = await this._uiSheet.pickers.pGetUserClass();
				if (ref && !this._isClosed) this._setClass(ref);
			});

		const notes = isOther
			? CharacterSheetLevels.getMulticlassNotes({ents: this._ctx.grants.classes.map(it => it.ent), abilities: this._ctx.derived.abilities})
			: [];

		this._dispClass
			.vee.empty()
			.vee.appends(veT`<div class="ve-flex ve-flex-wrap">${btns}${btnOther}</div>`);
		notes.forEach(note => veT`<div class="ve-muted ve-italic">${note.qq()}</div>`.vee.appendTo(this._dispClass));
	}

	_update_hp () {
		this._dispHp.vee.empty();

		const faces = this._getClassMeta()?.ent?.hd?.faces;
		if (!faces) return CharacterSheetUiUtil.getMuted("This class has no Hit Die.").vee.appendTo(this._dispHp);

		const {id, hp} = this._getLevelMeta();
		const average = CharacterSheetLevels.getHpAverage(faces);

		const btnAverage = veT`<button class="ve-btn ve-btn-xs ve-btn-default ${hp == null ? "ve-active" : ""}" aria-pressed="${hp == null}">Average (${average})</button>`
			.vee.onn("click", () => this._comp.assign(CharacterSheetLevels.getWithHp({state: this._comp.state, id, hp: null})));
		const btnRoll = veT`<button class="ve-btn ve-btn-xs ve-btn-default ${hp == null ? "" : "ve-active"}" aria-pressed="${hp != null}">${hp == null ? `Roll 1d${faces}` : `Rolled ${hp}`}</button>`
			.vee.onn("click", () => this._pHandleClick_roll({id, faces}));

		const hpMaxPrev = this._ctxPrev.derived.hpMax.total;
		const hpMax = this._ctx.derived.hpMax.total;

		this._dispHp
			.vee.appends(veT`<div class="ve-flex-v-center ve-flex-wrap">
				<div class="ve-flex-v-center ve-btn-group ve-mr-3">${btnAverage}${btnRoll}</div>
				<div>Maximum: ${hpMaxPrev} to <b>${hpMax}</b> <span class="ve-muted">(includes Constitution)</span></div>
			</div>`);
	}

	async _pHandleClick_roll ({id, faces}) {
		if (this._isRolling) return;
		this._isRolling = true;

		try {
			const result = await Renderer.dice.pRoll2(
				`1d${faces}`,
				{name: CharacterSheetUtil.getCharacterName(this._comp.state), label: "Hit Points"},
				{isResultUsed: true},
			);
			if (result == null || this._isClosed) return;
			if (!Number.isInteger(result) || result < 1 || result > faces) {
				return JqueryUtil.doToast({type: "danger", content: `Enter a number from 1 to ${faces}!`});
			}
			this._comp.assign(CharacterSheetLevels.getWithHp({state: this._comp.state, id, hp: result}));
		} finally {
			this._isRolling = false;
		}
	}

	_update_modifiers () {
		const {state, derived} = this._ctx;
		const modifiers = state.modifiers.filter(it => it.entity.isActive);

		this._fieldModifiers.vee.toggle(!!modifiers.length);

		const hash = JSON.stringify(modifiers.map(({id, entity: {target, note, source}}) => [id, target, note, source]));
		if (this._hashModifiers === hash) return;
		this._hashModifiers = hash;

		this._dispModifiers.vee.empty();
		if (!modifiers.length) return;

		veT`<div class="ve-muted ve-italic ve-mb-1">Change the values of any which grow with your level.</div>`.vee.appendTo(this._dispModifiers);
		modifiers
			.forEach(({id, entity}) => {
				const name = CharacterSheetUtil.getTargetDisplay({target: entity.target, state, derived});
				CharacterSheetUiUtil.getRow({
					name: `${name.qq()} <span class="ve-muted">${CharacterSheetUtil.getModifierReason(entity).qq()}</span>`,
					value: CharacterSheetUiUtil.getIptInt({
						value: entity.value,
						title: `${name} modifier`,
						clazz: "ve-w-60p",
						fnSet: value => this._comp.updateCollectionItem("modifiers", id, {value}),
					}),
				})
					.vee.appendTo(this._dispModifiers);
			});
	}

	_update_features () {
		const {classLevel} = this._getLevelMeta();
		const meta = this._getClassMeta();
		const features = meta ? CharacterSheetUiTabFeatures.getFeatures({meta, levelMin: classLevel, featureOptions: this._ctx.grants.featureOptions}) : [];

		const hash = JSON.stringify([meta?.hash, meta?.level, meta?.subclassName, this._ctx.grants.featureOptions.map(it => [it.name, it.level])]);
		if (this._hashFeatures === hash) return;
		this._hashFeatures = hash;

		this._fieldFeatures.vee.toggle(!!features.length);
		this._dispFeatures.vee.empty();
		[
			CharacterSheetUiTabFeatures.getDispExpertise({features, dataManager: this._uiSheet.dataManager}),
			...features.map(feature => CharacterSheetUiUtil.getDispRendered(feature)),
		]
			.filter(Boolean)
			.forEach(ele => ele.vee.appendTo(this._dispFeatures));
	}
}

export class CharacterSheetUiLevelUp {
	static show ({ui}) { new _CharacterSheetLevelUpModal({ui}).show(); }
}
