import {CharacterSheetLevels} from "./charactersheet-levels.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";
import {SITE_STYLE__CLASSIC, SITE_STYLE__ONE} from "../consts.js";
import {UtilsEntityBackground} from "../utils/utils-entity-background.js";
import {UtilsEntityRace} from "../utils/utils-entity-race.js";

export class CharacterSheetDataManager {
	static UID_TABLE_MULTICLASS_SLOTS = "Spellcasting; Multiclass Spellcaster: Spell Slots per Spell Level|XPHB";

	static _TOOL_GROUP_TO_ITM_TYP_ABVS = {
		"anyArtisansTool": ["AT"],
		"anyMusicalInstrument": ["INS"],
		"anyGamingSet": ["GS"],
		"any": ["AT", "INS", "GS", "T"],
	};

	static _isItemType (item, abv) { return !!item.type && DataUtil.itemType.unpackUid(item.type).abbreviation === abv; }

	static _EQUIPMENT_TYPE_TO_FN_MATCH = {
		"toolArtisan": it => this._isItemType(it, "AT"),
		"instrumentMusical": it => this._isItemType(it, "INS"),
		"setGaming": it => this._isItemType(it, "GS"),
		"weaponSimple": it => it.weaponCategory === "simple",
		"weaponSimpleMelee": it => it.weaponCategory === "simple" && this._isItemType(it, Parser.ITM_TYP_ABV__MELEE_WEAPON),
		"weaponMartial": it => it.weaponCategory === "martial",
		"weaponMartialMelee": it => it.weaponCategory === "martial" && this._isItemType(it, Parser.ITM_TYP_ABV__MELEE_WEAPON),
		"focusSpellcastingArcane": it => it.scfType === "arcane",
		"focusSpellcastingDruidic": it => it.scfType === "druid",
		"focusSpellcastingHoly": it => it.scfType === "holy",
	};

	static _getClassUid ({name, source}) { return `${name}|${source}`.toLowerCase(); }

	constructor () {
		this._classes = [];
		this._classUidToSubclasses = {};
		this._backgrounds = [];
		this._species = [];
		this._feats = [];
		this._items = [];

		this._pageToLookup = {};
		this._uidToFeat = {};
		this._toolGroupToNames = {};
	}

	getClasses () { return this._classes; }
	getSubclasses (cls) { return this._classUidToSubclasses[this.constructor._getClassUid(cls)] || []; }
	getBackgrounds () { return this._backgrounds; }
	getSpecies () { return this._species; }
	getFeats () { return this._feats; }
	getItems () { return this._items; }

	getFeatByUid (uid) { return this._uidToFeat[uid.toLowerCase()] || null; }
	getToolNames (group) { return this._toolGroupToNames[group] || null; }

	getItemsByEquipmentType (equipmentType) {
		const isMatch = this.constructor._EQUIPMENT_TYPE_TO_FN_MATCH[equipmentType];
		if (!isMatch) return [];

		const byName = {};
		this._items
			.filter(it => it.edition !== SITE_STYLE__CLASSIC && (!it.rarity || it.rarity === "none") && isMatch(it))
			.forEach(it => byName[it.name] ||= it);
		return Object.values(byName)
			.sort((a, b) => SortUtil.ascSortLower(a.name, b.name));
	}

	/* -------------------------------------------- */

	async pInit () {
		const [classes, subclasses, backgrounds, species, feats, items] = await Promise.all([
			this._pLoadAll({page: "class", prop: "class"}),
			this._pLoadAll({page: "subclass", prop: "subclass"}),
			this._pLoadAll({page: UrlUtil.PG_BACKGROUNDS, prop: "background"}),
			this._pLoadAll({page: UrlUtil.PG_RACES, prop: "race"}),
			this._pLoadAll({page: UrlUtil.PG_FEATS, prop: "feat"}),
			this._pLoadAll({page: UrlUtil.PG_ITEMS, prop: "item"}),
		]);

		this._classes = classes.filter(it => it.edition !== SITE_STYLE__CLASSIC);
		subclasses.forEach(ent => {
			const uid = this.constructor._getClassUid({name: ent.className, source: ent.classSource});
			(this._classUidToSubclasses[uid] ||= []).push(ent);
		});
		this._backgrounds = MiscUtil.copyFast(backgrounds);
		this._backgrounds.forEach(ent => UtilsEntityBackground.mutMigrateForVersion(ent, {styleHint: SITE_STYLE__ONE}));
		this._species = MiscUtil.copyFast(species);
		this._species.forEach(ent => UtilsEntityRace.mutMigrateForVersion(ent, {styleHint: SITE_STYLE__ONE}));
		this._feats = feats;
		this._items = items.filter(it => !it._isItemGroup);

		this._pageToLookup = {
			[UrlUtil.PG_CLASSES]: this._getHashLookup({page: UrlUtil.PG_CLASSES, ents: this._classes}),
			[UrlUtil.PG_BACKGROUNDS]: this._getHashLookup({page: UrlUtil.PG_BACKGROUNDS, ents: this._backgrounds}),
			[UrlUtil.PG_RACES]: this._getHashLookup({page: UrlUtil.PG_RACES, ents: this._species}),
			[UrlUtil.PG_FEATS]: this._getHashLookup({page: UrlUtil.PG_FEATS, ents: this._feats}),
			[UrlUtil.PG_ITEMS]: this._getHashLookup({page: UrlUtil.PG_ITEMS, ents: items}),
		};

		this._uidToFeat = this._feats.mergeMap(ent => ({[`${ent.name}|${ent.source}`.toLowerCase()]: ent}));

		this._toolGroupToNames = Object.entries(this.constructor._TOOL_GROUP_TO_ITM_TYP_ABVS)
			.mergeMap(([group, abvs]) => ({
				[group]: this._items
					.filter(it => it.type && abvs.includes(DataUtil.itemType.unpackUid(it.type).abbreviation))
					.map(it => it.name.toLowerCase())
					.unique()
					.sort(SortUtil.ascSortLower),
			}));
	}

	async _pLoadAll ({page, prop}) {
		return [
			...(await DataLoader.pCacheAndGetAllSite(page)),
			...(await DataLoader.pCacheAndGetAllPrerelease(page)),
			...(await DataLoader.pCacheAndGetAllBrew(page)),
		]
			.filter(ent => !ExcludeUtil.isExcluded(
				UrlUtil.URL_TO_HASH_BUILDER[prop](ent),
				prop,
				SourceUtil.getEntitySource(ent),
				{isNoCount: true},
			));
	}

	_getHashLookup ({page, ents}) {
		return ents.mergeMap(ent => ({[UrlUtil.URL_TO_HASH_BUILDER[page](ent)]: ent}));
	}

	/* -------------------------------------------- */

	async pGetByRef (ref) {
		if (!ref) return null;

		const lookup = this._pageToLookup[ref.page];
		if (lookup) return lookup[ref.hash] || null;

		try {
			return (await DataLoader.pCacheAndGet(ref.page, ref.source, ref.hash, {isSilent: true})) || null;
		} catch (e) {
			setTimeout(() => { throw e; });
			return null;
		}
	}

	async pGetByUid (page, uid) {
		return this.pGetByRef(this.getRefByUid(page, uid));
	}

	getRefByUid (page, uid) {
		const [name, source] = CharacterSheetUtil.getNormalizedUid(uid).split("|");
		return {
			page,
			source: Parser.sourceJsonToJson(source),
			hash: UrlUtil.URL_TO_HASH_BUILDER[page]({name, source}),
			name: name.toTitleCase(),
		};
	}

	async pGetEntitiesByUid (page, uids) {
		return (await uids.unique().pMap(async uid => ({[uid]: await this.pGetByUid(page, uid)})))
			.mergeMap(it => it);
	}

	async pGetResolved (state) {
		const pGetCollection = async prop => (await state[prop].pMap(async ({id, entity}) => ({[id]: await this.pGetByRef(entity.ref)})))
			.mergeMap(it => it);

		const classMetas = CharacterSheetLevels.getClassMetas(state);

		const [entsClass, background, species, feats, optionalfeatures, items, spells, tableSlots] = await Promise.all([
			Promise.all(classMetas.map(({ref}) => this.pGetByRef(ref))),
			this.pGetByRef(state.refBackground),
			this.pGetByRef(state.refSpecies),
			pGetCollection("feats"),
			pGetCollection("optionalfeatures"),
			pGetCollection("inventory"),
			pGetCollection("spells"),
			classMetas.length > 1 ? this.pGetByUid(UrlUtil.PG_TABLES, this.constructor.UID_TABLE_MULTICLASS_SLOTS) : null,
		]);

		const classes = classMetas.mergeMap(({hash}, ix) => ({[hash]: entsClass[ix]}));

		return {cls: entsClass[0] ?? null, classes, background, species, feats, optionalfeatures, items, spells, tableSlots};
	}
}
