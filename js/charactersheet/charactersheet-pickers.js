import {SITE_STYLE__CLASSIC} from "../consts.js";
import {ModalFilterClasses} from "../filter-classes-raw.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";

class _ModalFilterClassesCharacterSheet extends ModalFilterClasses {
	async _pGetBlocklistedAllData () {
		return (await super._pGetBlocklistedAllData())
			.filter(cls => cls.edition !== SITE_STYLE__CLASSIC)
			.map(cls => ({...cls, subclasses: []}));
	}
}

class _ModalFilterSpellsCharacterSheet extends ModalFilterSpells {
	_spellsKnown = [];
	_hashesSelected = new Set();

	setSpells ({spellsKnown, refsSelected}) {
		this._spellsKnown = spellsKnown;
		this._hashesSelected = new Set(refsSelected.map(it => it.hash));
	}

	async pPreloadHidden (eleModalInner) {
		await super.pPreloadHidden(eleModalInner);
		this._doUpdateKnown();
	}

	/** Include items hidden by the search/filter, as otherwise these would be deselected. */
	_getItemsConfirmed () { return this._filterCache.list.items.filter(({data: {cbSel}}) => cbSel.checked && !cbSel.disabled); }

	/** Resolve to `null` on cancel, to distinguish this from deselecting everything. */
	async _pGetShowModal (resolve) { return super._pGetShowModal(() => resolve(null)); }

	_doUpdateKnown () {
		const nameToSpells = Object.groupBy(this._spellsKnown, ({ref, ent}) => (ent?.name ?? ref.name).toLowerCase());

		this._filterCache.list.items
			.forEach(({ele, name, values, data: {hash, cbSel}}) => {
				const spells = nameToSpells[name.toLowerCase()];
				const isSelected = this._hashesSelected.has(hash);
				const isLocked = !!spells && !isSelected;

				cbSel.checked = isSelected || isLocked;
				cbSel.disabled = isLocked;
				ele.classList.toggle("list-multi-selected", isSelected);
				ele.title = isLocked ? "Already known, and not part of this selection" : "";

				ele.querySelector(`[data-name="known"]`)?.remove();
				if (!spells) return;

				const ptSources = spells
					.map(({ref, sourceName}) => `${sourceName}${ref.source === values.sourceJson ? "" : ` [${Parser.sourceJsonToAbv(ref.source)}]`}`)
					.unique()
					.join(", ");
				const [, , eleName] = ele.firstElementChild.children;
				veT`<span class="ve-muted ve-small ve-italic ve-ml-2" data-name="known">Known: ${ptSources.qq()}</span>`.vee.appendTo(eleName);
			});
	}
}

export class CharacterSheetPickers {
	static _NAMESPACE = "charactersheet";

	constructor ({dataManager}) {
		const getOpts = ({name, allData = null, isRadio = false}) => ({
			namespace: `${this.constructor._NAMESPACE}.${name}`,
			isRadio,
			...allData ? {allData} : {},
		});

		this._modalClasses = new _ModalFilterClassesCharacterSheet(getOpts({name: "classes"}));
		this._modalBackgrounds = new ModalFilterBackgrounds(getOpts({name: "backgrounds", allData: dataManager.getBackgrounds(), isRadio: true}));
		this._modalSpecies = new ModalFilterRaces(getOpts({name: "species", allData: dataManager.getSpecies(), isRadio: true}));
		this._modalFeats = new ModalFilterFeats(getOpts({name: "feats", allData: dataManager.getFeats()}));
		this._modalOptionalfeatures = new ModalFilterOptionalFeatures(getOpts({name: "optionalfeatures"}));
		this._modalSpells = new _ModalFilterSpellsCharacterSheet(getOpts({name: "spells"}));
		this._modalItems = new ModalFilterItems(getOpts({name: "items", allData: dataManager.getItems()}));
	}

	async _pGetUserRefs ({modal, page, filterExpression = null}) {
		if (!filterExpression) {
			await modal.pPreloadHidden();
			modal.pageFilter.filterBox.reset();
		}

		const selected = await modal.pGetUserSelection({filterExpression});
		if (!selected) return null;

		return selected
			.map(it => ({
				page,
				source: it.values.sourceJson,
				hash: it.data.hash,
				name: it.name,
			}));
	}

	async pGetUserClass () {
		const selected = await this._modalClasses.pGetUserSelection({isSubclassDisabled: true});
		return selected?.class
			? CharacterSheetUtil.getRef({page: UrlUtil.PG_CLASSES, ent: selected.class})
			: null;
	}

	async pGetUserBackground () {
		return (await this._pGetUserRefs({modal: this._modalBackgrounds, page: UrlUtil.PG_BACKGROUNDS}))[0] || null;
	}

	async pGetUserSpecies () {
		return (await this._pGetUserRefs({modal: this._modalSpecies, page: UrlUtil.PG_RACES}))[0] || null;
	}

	async pGetUserFeats ({categories = null} = {}) {
		return this._pGetUserRefs({
			modal: this._modalFeats,
			page: UrlUtil.PG_FEATS,
			filterExpression: categories?.length ? `category=${categories.join(";")}` : null,
		});
	}

	async pGetUserOptionalfeatures ({featureTypes = null} = {}) {
		return this._pGetUserRefs({
			modal: this._modalOptionalfeatures,
			page: UrlUtil.PG_OPT_FEATURES,
			filterExpression: featureTypes?.length ? `feature type=${featureTypes.join(";")}` : null,
		});
	}

	/**
	 * @param [opts]
	 * @param [opts.filterExpression]
	 * @param [opts.spellsKnown] Spell metas (see `ctx.spells`) to show as known. Those not in `refsSelected` are locked.
	 * @param [opts.refsSelected] The current selection, which the user may deselect.
	 * @return {Promise<?Array>} The complete new selection, or `null` if the user cancelled.
	 */
	async pGetUserSpells ({filterExpression = null, spellsKnown = [], refsSelected = []} = {}) {
		this._modalSpells.setSpells({spellsKnown, refsSelected});
		const refs = await this._pGetUserRefs({modal: this._modalSpells, page: UrlUtil.PG_SPELLS, filterExpression});
		if (!refs) return null;

		// Keep any which are not in the list (e.g. from unloaded homebrew), as the user had no chance to deselect them
		const hashesListed = new Set(this._modalSpells.allData.map(ent => UrlUtil.URL_TO_HASH_BUILDER[UrlUtil.PG_SPELLS](ent)));
		return [...refsSelected.filter(ref => !hashesListed.has(ref.hash)), ...refs];
	}

	async pGetUserItems ({filterExpression = null} = {}) {
		return this._pGetUserRefs({modal: this._modalItems, page: UrlUtil.PG_ITEMS, filterExpression});
	}
}
