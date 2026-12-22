import {CharacterSheetBuilder} from "./charactersheet-builder.js";
import {CharacterSheetCalculator} from "./charactersheet-calculator.js";
import {DICE_MODE__DIGITAL, DICE_MODE__PHYSICAL, MAX_LEVEL, ORIGIN__BACKGROUND, ORIGIN__CLASS, ORIGIN__SPECIES, SOURCE_KEY__CUSTOM} from "./charactersheet-consts.js";
import {CharacterSheetGrants} from "./charactersheet-grants.js";
import {CharacterSheetPickers} from "./charactersheet-pickers.js";
import {CharacterSheetPlay} from "./charactersheet-play.js";
import {CharacterSheetUiAbilities} from "./charactersheet-ui-abilities.js";
import {CharacterSheetUiFocus} from "./charactersheet-ui-focus.js";
import {CharacterSheetUiHeader} from "./charactersheet-ui-header.js";
import {CharacterSheetUiLevelUp} from "./charactersheet-ui-levelup.js";
import {CharacterSheetUiPrint} from "./charactersheet-ui-print.js";
import {CharacterSheetUiRest} from "./charactersheet-ui-rest.js";
import {CharacterSheetUiTabActions} from "./charactersheet-ui-tab-actions.js";
import {CharacterSheetUiTabCharacter} from "./charactersheet-ui-tab-character.js";
import {CharacterSheetUiTabFeatures} from "./charactersheet-ui-tab-features.js";
import {CharacterSheetUiTabInventory} from "./charactersheet-ui-tab-inventory.js";
import {CharacterSheetUiTabNotes} from "./charactersheet-ui-tab-notes.js";
import {CharacterSheetUiTabSpells} from "./charactersheet-ui-tab-spells.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";

export class CharacterSheetUi extends BaseComponent {
	static _FILE_TYPE = "charactersheet";
	static _STORAGE_KEY_META = "meta";
	static _MEDIA_QUERY_NARROW = "(max-width: 991px)";

	static _CLASSES_TABS = [
		CharacterSheetUiTabActions,
		CharacterSheetUiTabSpells,
		CharacterSheetUiTabInventory,
		CharacterSheetUiTabFeatures,
		CharacterSheetUiTabCharacter,
		CharacterSheetUiTabNotes,
	];

	constructor ({manager, dataManager}) {
		super();

		TabUiUtil.decorate(this, {isInitMeta: true});

		this._manager = manager;
		this._dataManager = dataManager;
		this._pickers = new CharacterSheetPickers({dataManager});

		this._isBuilderActive = false;

		this._ctx = null;
		this._updateToken = 0;
		this._modules = [];
		this._hooksUpdate = [];

		this._selCharacter = null;
		this._btnEdit = null;
		this._btnDiceMode = null;
		this._btnLevelUp = null;
		this._wrpMain = null;
		this._eleAbilities = null;
		this._wrpAbilitiesWide = null;
		this._wrpAbilitiesNarrow = null;
		this._btnTabAbilities = null;

		this._mediaQueryNarrow = window.matchMedia(this.constructor._MEDIA_QUERY_NARROW);
	}

	get comp () { return this._manager.activeComponent; }
	get ctx () { return this._ctx; }
	get dataManager () { return this._dataManager; }
	get pickers () { return this._pickers; }

	addHookUpdate (hook) { this._hooksUpdate.push(hook); }
	removeHookUpdate (hook) { this._hooksUpdate = this._hooksUpdate.filter(it => it !== hook); }

	/* -------------------------------------------- */

	async pInit () {
		const savedMeta = await StorageUtil.pGetForPage(this.constructor._STORAGE_KEY_META);
		if (savedMeta) this._proxyAssignSimple("meta", savedMeta);
		this._addHookAll("meta", MiscUtil.throttle(() => StorageUtil.pSetForPage(this.constructor._STORAGE_KEY_META, MiscUtil.copyFast(this.__meta)), 100));
	}

	render (parent) {
		this._wrpMain = veT`<div class="ve-flex-col ve-grow ve-min-h-0"></div>`;

		parent
			.vee.empty()
			.vee.addClass("ve-charsheet")
			.vee.appends(this._render_getToolbar())
			.vee.appends(this._wrpMain);

		this._mediaQueryNarrow.addEventListener("change", () => this._doPlaceAbilities());

		this._manager.addHookActive(() => {
			this._isBuilderActive = false;
			this._doRenderActive();
		});
		this._doRenderActive();
	}

	/* -------------------------------------------- */

	_render_getToolbar () {
		this._selCharacter = veT`<select class="ve-form-control ve-input-xs ve-max-w-300p ve-mr-2" aria-label="Character"></select>`
			.vee.onn("change", () => this._manager.pSetActive(this._selCharacter.vee.val()));

		this._btnEdit = veT`<button class="ve-btn ve-btn-xs ve-btn-default ve-mr-2" title="Edit Character Choices">Edit</button>`
			.vee.onn("click", () => {
				this._isBuilderActive = !this._isBuilderActive;
				this._doRenderActive();
			});

		const btnNew = veT`<button class="ve-btn ve-btn-xs ve-btn-primary ve-mr-2" title="Create a Character"><span class="glyphicon glyphicon-plus"></span> New</button>`
			.vee.onn("click", () => this._pDoCreate());

		const btnDuplicate = veT`<button class="ve-btn ve-btn-xs ve-btn-default" title="Duplicate Character" aria-label="Duplicate Character"><span class="glyphicon glyphicon-duplicate"></span></button>`
			.vee.onn("click", () => this._manager.pDuplicate(this._manager.activeId));

		const btnExport = veT`<button class="ve-btn ve-btn-xs ve-btn-default" title="Save Character to File" aria-label="Save Character to File"><span class="glyphicon glyphicon-download"></span></button>`
			.vee.onn("click", () => this._doExport());

		const btnPrint = veT`<button class="ve-btn ve-btn-xs ve-btn-default" title="Print Character" aria-label="Print Character"><span class="glyphicon glyphicon-print"></span></button>`
			.vee.onn("click", () => this._pDoPrint());

		const btnImport = veT`<button class="ve-btn ve-btn-xs ve-btn-default" title="Load Character from File" aria-label="Load Character from File"><span class="glyphicon glyphicon-upload"></span></button>`
			.vee.onn("click", () => this._pDoImport());

		const btnDelete = veT`<button class="ve-btn ve-btn-xs ve-btn-danger" title="Delete Character" aria-label="Delete Character"><span class="glyphicon glyphicon-trash"></span></button>`
			.vee.onn("click", () => this._pDoDelete());

		this._btnLevelUp = veT`<button class="ve-btn ve-btn-xs ve-btn-default ve-mr-2" title="Gain a Level">Level Up</button>`
			.vee.onn("click", () => this._doShowModal(opts => CharacterSheetUiLevelUp.show(opts)));

		const btnRestShort = veT`<button class="ve-btn ve-btn-xs ve-btn-default" title="Take a Short Rest">Short Rest</button>`
			.vee.onn("click", () => this._doShowModal(opts => CharacterSheetUiRest.showShort(opts)));

		const btnRestLong = veT`<button class="ve-btn ve-btn-xs ve-btn-default" title="Take a Long Rest">Long Rest</button>`
			.vee.onn("click", () => this._doShowModal(opts => CharacterSheetUiRest.showLong(opts)));

		this._btnDiceMode = veT`<button class="ve-btn ve-btn-xs ve-btn-default ve-mr-2"></button>`
			.vee.onn("click", () => {
				this.comp.state.diceMode = this._isDicePhysical() ? DICE_MODE__DIGITAL : DICE_MODE__PHYSICAL;
				this._doUpdateDiceMode();
			});

		this._wrpRests = veT`<div class="ve-flex-v-center ve-btn-group ve-mr-2">${btnRestShort}${btnRestLong}</div>`;

		this._elesRequireActive = [this._selCharacter, this._btnEdit, this._btnDiceMode, btnDuplicate, btnExport, btnPrint, btnDelete];

		return veT`<div class="ve-flex-v-center ve-flex-wrap ve-no-shrink ve-mb-2">
			${this._selCharacter}
			${btnNew}
			${this._btnEdit}
			${this._btnLevelUp}
			${this._wrpRests}
			${this._btnDiceMode}
			<div class="ve-flex-v-center ve-btn-group">${btnDuplicate}${btnExport}${btnPrint}${btnImport}${btnDelete}</div>
		</div>`;
	}

	_doShowModal (fnShow) {
		if (this._ctx) fnShow({ui: this});
	}

	_isDicePhysical () { return this.comp?.state.diceMode === DICE_MODE__PHYSICAL; }

	_doUpdateDiceMode () {
		const isPhysical = this._isDicePhysical();
		Renderer.dice.setIsManualMode(isPhysical);
		this._btnDiceMode
			.vee.txt(`Dice: ${isPhysical ? "Physical" : "Digital"}`)
			.vee.attr("title", isPhysical ? "Clicking a roll shows what to roll with your own dice. Click to switch to digital dice." : "Clicking a roll rolls in the dice roller. Click to switch to physical dice.");
	}

	async _pDoCreate () {
		await this._manager.pCreate();
		this._isBuilderActive = true;
		this._doRenderActive();
	}

	_doExport () {
		const {activeId} = this._manager;
		const name = this.comp.state.name || "character";
		DataUtil.userDownload(
			`charactersheet-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "character"}`,
			this._manager.getExport(activeId),
			{fileType: this.constructor._FILE_TYPE},
		);
	}

	async _pDoPrint () {
		const {state} = this.comp.getSaveableState();
		// Temporary effects would otherwise be baked into the printed values
		const comp = {getSaveableState: () => ({state: {...state, effectsActive: {}}})};
		CharacterSheetUiPrint.print(await this.pGetCtx(comp));
	}

	async _pDoImport () {
		const {jsons, errors} = await InputUiUtil.pGetUserUploadJson({expectedFileTypes: [this.constructor._FILE_TYPE]});

		DataUtil.doHandleFileLoadErrorsGeneric(errors);

		if (!jsons?.length) return;
		try {
			await this._manager.pImport(jsons[0]);
		} catch (e) {
			JqueryUtil.doToast({type: "danger", content: e.message});
		}
	}

	async _pDoDelete () {
		const name = CharacterSheetUtil.getCharacterName(this.comp.state);
		if (!await InputUiUtil.pGetUserBoolean({
			title: "Delete Character",
			htmlDescription: `<div>This will permanently delete "${name.qq()}".<br>Are you sure?</div>`,
			textYes: "Delete",
			textNo: "Cancel",
		})) return;

		await this._manager.pDelete(this._manager.activeId);
	}

	_doUpdateToolbar () {
		const metas = this._manager.getCharacterMetas();

		this._elesRequireActive.forEach(ele => ele.vee.toggle(!!metas.length));
		this._btnEdit.vee.toggleClass("ve-active", this._isBuilderActive);
		this._wrpRests.vee.toggle(!!metas.length && !this._isBuilderActive);
		const cntLevels = this.comp?.state.levels.length || 0;
		this._btnLevelUp
			.vee.toggle(!!metas.length && !this._isBuilderActive)
			.vee.prop("disabled", !cntLevels || cntLevels >= MAX_LEVEL);
		this._doUpdateDiceMode();
		this._wrpMain.vee.attr("data-roll-name-ancestor-roller", this.comp ? CharacterSheetUtil.getCharacterName(this.comp.state) : "");

		const html = metas
			.map(({id, name}) => `<option value="${id}">${CharacterSheetUtil.getCharacterName({name}).qq()}</option>`)
			.join("");
		if (this._selCharacter.innerHTML !== html) this._selCharacter.vee.html(html);
		if (metas.length) this._selCharacter.vee.val(this._manager.activeId);
	}

	/* -------------------------------------------- */

	_doRenderActive () {
		this._ctx = null;
		this._updateToken++;
		this._modules = [];
		this._hooksUpdate = [];
		this._resetTabs();
		this._wrpMain.vee.empty();
		this._doUpdateToolbar();

		if (!this.comp) return this._doRenderActive_none();

		if (this._isBuilderActive) this._doRenderActive_builder();
		else this._doRenderActive_sheet();

		this._doBindComponent();
		this._pDoUpdate().then(null);
	}

	_doBindComponent () {
		const {comp} = this;
		if (this._compBound === comp) return;
		this._compBound = comp;

		const doUpdateDebounced = MiscUtil.debounce(() => {
			if (this.comp === comp) this._pDoUpdate().then(null);
		}, 10);
		comp.addHookAllBase(() => doUpdateDebounced());
	}

	_doRenderActive_none () {
		const btnNew = veT`<button class="ve-btn ve-btn-primary ve-mr-2">New Character</button>`
			.vee.onn("click", () => this._pDoCreate());
		const btnImport = veT`<button class="ve-btn ve-btn-default">Load from File</button>`
			.vee.onn("click", () => this._pDoImport());

		veT`<div class="ve-flex-col ve-flex-vh-center ve-grow">
			<div class="initial-message initial-message--med ve-mb-3">No character selected.</div>
			<div class="ve-flex-v-center">${btnNew}${btnImport}</div>
		</div>`
			.vee.appendTo(this._wrpMain);
	}

	_doRenderActive_builder () {
		const builder = new CharacterSheetBuilder({
			ui: this,
			fnDone: () => {
				this._isBuilderActive = false;
				this._doRenderActive();
			},
		});
		builder.render(this._wrpMain);
		this._modules = [builder];
	}

	_doRenderActive_sheet () {
		const header = new CharacterSheetUiHeader({ui: this});
		const abilities = new CharacterSheetUiAbilities({ui: this});
		const tabs = this.constructor._CLASSES_TABS.map(Cls => new Cls({ui: this}));

		this._eleAbilities = veT`<div class="ve-charsheet__abilities"></div>`;
		this._wrpAbilitiesWide = veT`<div class="ve-charsheet__col-abilities"></div>`;

		const [tabMetaAbilities, ...tabMetas] = this._renderTabs([
			new TabUiUtil.TabMeta({name: "Abilities"}),
			...this.constructor._CLASSES_TABS.map(Cls => new TabUiUtil.TabMeta({name: Cls.NAME})),
		]);
		this._btnTabAbilities = tabMetaAbilities.btnTab;
		this._wrpAbilitiesNarrow = tabMetaAbilities.wrpTab;

		const wrpHeader = veT`<div></div>`;

		[tabMetaAbilities, ...tabMetas]
			.forEach(({btnTab}) => btnTab.className = `ve-charsheet__tab ${btnTab.classList.contains("ve-active") ? "ve-active" : ""}`);

		veT`<div class="ve-charsheet__paper ve-flex-col ve-min-h-0">
			${wrpHeader}
			<div class="ve-charsheet__main ve-min-h-0">
				${this._wrpAbilitiesWide}
				<div class="ve-min-w-0 ve-min-h-0">${[tabMetaAbilities, ...tabMetas].map(it => it.wrpTab)}</div>
				<div class="ve-charsheet__tabs ve-flex-col">${[tabMetaAbilities, ...tabMetas].map(it => it.btnTab)}</div>
			</div>
		</div>`
			.vee.appendTo(this._wrpMain);

		header.render(wrpHeader);
		abilities.render(this._eleAbilities);
		tabs.forEach((tab, i) => tab.render(tabMetas[i].wrpTab));

		this._modules = [header, abilities, ...tabs];

		if (this.ixActiveTabSheet == null) this._setIxActiveTab({ixActiveTab: 1});
		this._doPlaceAbilities();
	}

	get ixActiveTabSheet () { return this._getIxActiveTab(); }

	_doPlaceAbilities () {
		if (!this._eleAbilities?.isConnected && !this._wrpAbilitiesWide?.isConnected) return;

		const isNarrow = this._mediaQueryNarrow.matches;
		(isNarrow ? this._wrpAbilitiesNarrow : this._wrpAbilitiesWide).vee.appends(this._eleAbilities);
		this._wrpAbilitiesWide.vee.toggle(!isNarrow);
		this._btnTabAbilities.vee.toggle(isNarrow);
		if (!isNarrow && this._getIxActiveTab() === 0) this._setIxActiveTab({ixActiveTab: 1});
	}

	/* -------------------------------------------- */

	async _pDoUpdate () {
		const token = ++this._updateToken;
		const {comp} = this;
		if (!comp) return;

		const ctx = await this.pGetCtx(comp);
		if (token !== this._updateToken) return;

		const pruned = CharacterSheetPlay.getPruned({state: comp.state, ctx, meta: comp.pruneMeta});
		comp.pruneMeta = null;
		if (pruned) return comp.assign(pruned);

		this._ctx = ctx;
		this._doUpdateToolbar();
		CharacterSheetUiFocus.doKeepFocus(() => {
			this._modules.forEach(it => it.update(ctx));
			this._hooksUpdate.forEach(hook => hook(ctx));
		});
	}

	async pGetCtx (comp) {
		const state = MiscUtil.copyFast(comp.getSaveableState().state);

		const resolved = await this._dataManager.pGetResolved(state);
		const grants = CharacterSheetGrants.getGrants({
			state,
			resolved,
			fnGetFeat: uid => this._dataManager.getFeatByUid(uid),
			fnGetSubclasses: cls => this._dataManager.getSubclasses(cls),
			fnGetFoundryData: key => this._dataManager.getFoundryData(key),
		});
		const derived = CharacterSheetCalculator.getDerived({state, resolved, grants});

		const [spellsByUid, optionalfeatures] = await Promise.all([
			this._dataManager.pGetEntitiesByUid(UrlUtil.PG_SPELLS, grants.spells.map(it => it.uid)),
			this._dataManager.pGetEntitiesByUid(UrlUtil.PG_OPT_FEATURES, grants.optionalfeatures.map(it => it.uid)),
		]);

		const spells = this._getSpellMetas({state, resolved, grants, derived, spellsByUid});

		return {
			state,
			resolved,
			grants,
			derived,
			optionalfeatures,
			spells,
			effectsSwitchable: this._getEffectsSwitchable({grants, spells}),
		};
	}

	_getEffectsSwitchable ({grants, spells}) {
		return [
			...grants.effectsSwitchable,
			...spells
				.filter(({ent, isPrepared}) => ent && (ent.level === 0 || isPrepared))
				.flatMap(({ent}) => (this._dataManager.getFoundryData(CharacterSheetUtil.getEntityKey({prop: "spell", ent}))?.effectsSwitchable || [])
					.map(effect => ({...effect, isConcentration: !!ent.duration?.some(it => it.concentration)}))),
		]
			.filter((it, i, arr) => CharacterSheetCalculator.isEffectUsed(it) && arr.findIndex(other => other.id === it.id) === i);
	}

	_getSpellMetas ({state, resolved, grants, derived, spellsByUid}) {
		const sourceKeyToName = {
			...grants.classes.mergeMap(({origin, originSubclass, ent, subclassName}) => ({[origin]: ent?.name, [originSubclass]: subclassName})),
			[ORIGIN__SPECIES]: resolved.species?.name,
			[ORIGIN__BACKGROUND]: resolved.background?.name,
			[SOURCE_KEY__CUSTOM]: "Custom",
			...grants.feats.mergeMap(({key, ent}) => ({[key]: ent?.name})),
			...derived.spellcasting.mergeMap(({sourceKey, name}) => ({[sourceKey]: name})),
		};
		const getSourceName = sourceKey => sourceKeyToName[sourceKey] || "Other";

		const classHashToOrigin = grants.classes.mergeMap(({hash, origin}) => ({[hash]: origin}));

		return [
			...grants.spells.map(({uid, sourceKey, freeCasts, isPreparable = false}) => ({
				id: null,
				uid,
				ref: this._dataManager.getRefByUid(UrlUtil.PG_SPELLS, uid),
				ent: spellsByUid[uid],
				sourceKey,
				sourceName: getSourceName(sourceKey),
				isGranted: true,
				isPreparable,
				isPrepared: !isPreparable || !!state.spellsPrepared[CharacterSheetPlay.getSpellKey({sourceKey, uid})],
				freeCasts,
			})),
			...state.spells
				.filter(({entity}) => CharacterSheetUtil.isSpellAvailable({entity, state}))
				.map(({id, entity: {ref, sourceKey: sourceKeyStored, classHash, isPrepared}}) => {
					const sourceKey = sourceKeyStored === ORIGIN__CLASS ? classHashToOrigin[classHash] : sourceKeyStored;
					return {
						id,
						uid: `${ref.name}|${ref.source}`.toLowerCase(),
						ref,
						ent: resolved.spells[id],
						sourceKey,
						sourceName: getSourceName(sourceKey),
						isGranted: false,
						isPreparable: false,
						isPrepared,
						freeCasts: null,
					};
				}),
		];
	}
}
