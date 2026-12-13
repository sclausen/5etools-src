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
		this._modalSpells = new ModalFilterSpells(getOpts({name: "spells"}));
		this._modalItems = new ModalFilterItems(getOpts({name: "items", allData: dataManager.getItems()}));
	}

	async _pGetUserRefs ({modal, page, filterExpression = null}) {
		if (!filterExpression) {
			await modal.pPreloadHidden();
			modal.pageFilter.filterBox.reset();
		}

		return (await modal.pGetUserSelection({filterExpression}) || [])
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

	async pGetUserSpells ({filterExpression = null} = {}) {
		return this._pGetUserRefs({modal: this._modalSpells, page: UrlUtil.PG_SPELLS, filterExpression});
	}

	async pGetUserItems ({filterExpression = null} = {}) {
		return this._pGetUserRefs({modal: this._modalItems, page: UrlUtil.PG_ITEMS, filterExpression});
	}
}
