import "../../../js/parser.js";
import "../../../js/utils.js";
import "../../../js/utils-ui.js";
import "../../../js/hist.js";
import "../../../js/utils-dataloader.js";
import "../../../js/utils-config.js";
import "../../../js/render.js";
import "../../../js/render-dice.js";
import {patchLoadJson, unpatchLoadJson} from "../../../node/util.js";
import {CharacterSheetCalculator} from "../../../js/charactersheet/charactersheet-calculator.js";
import {CharacterSheetComponent} from "../../../js/charactersheet/charactersheet-component.js";
import {CharacterSheetGrants} from "../../../js/charactersheet/charactersheet-grants.js";

const _TOOL_NAMES = {
	anyArtisansTool: ["smith's tools", "weaver's tools"],
	anyMusicalInstrument: ["drum", "lute"],
	anyGamingSet: ["dice set"],
	any: ["smith's tools", "weaver's tools", "drum", "lute", "dice set", "thieves' tools"],
};

let _data = null;

export const pLoadTestData = async () => {
	patchLoadJson();
	try {
		const [classes, backgrounds, species, feats, items] = await Promise.all([
			DataLoader.pCacheAndGetAllSite("class"),
			DataLoader.pCacheAndGetAllSite(UrlUtil.PG_BACKGROUNDS),
			DataLoader.pCacheAndGetAllSite(UrlUtil.PG_RACES),
			DataLoader.pCacheAndGetAllSite(UrlUtil.PG_FEATS),
			DataLoader.pCacheAndGetAllSite(UrlUtil.PG_ITEMS),
		]);
		_data = {classes, backgrounds, species, feats, items};
	} finally {
		unpatchLoadJson();
	}
};

const _find = (prop, name, source) => {
	const out = _data[prop].find(it => it.name === name && it.source === source);
	if (!out) throw new Error(`No "${prop}" with name "${name}" and source "${source}"!`);
	return out;
};

export const getItemByUid = uid => _data.items.find(it => DataUtil.proxy.getUid("item", it) === DataUtil.proxy.getUid("item", DataUtil.proxy.unpackUid("item", uid, "item"))) || null;
export const getAllEntities = prop => _data[prop];
export const getItem = (name, source = "XPHB") => _find("items", name, source);
export const getClass = (name, source = "XPHB") => _find("classes", name, source);
export const getBackground = (name, source = "XPHB") => _find("backgrounds", name, source);
export const getFeatByUid = uid => _data.feats.find(it => DataUtil.proxy.getUid("feat", it) === uid.toLowerCase());

export const getCharacter = ({cls = null, background = null, species = null, level = 1, state = {}, items = {}} = {}) => {
	const comp = new CharacterSheetComponent();
	comp.setStateFrom({
		state: {
			levels: cls ? [...new Array(level)].map((_, i) => ({id: `level-${i}`, entity: {}})) : [],
			inventory: Object.entries(items).map(([id, {ent, ...rest}]) => ({id, entity: {ref: null, name: ent?.name, quantity: 1, isEquipped: true, ...rest}})),
			...state,
		},
	});

	const resolved = {
		cls: cls ? getClass(cls) : null,
		background: background ? getBackground(background) : null,
		species: species ? _find("species", species, "XPHB") : null,
		feats: {},
		optionalfeatures: {},
		spells: {},
		items: Object.fromEntries(Object.entries(items).map(([id, {ent}]) => [id, ent])),
	};

	const getGrants = () => CharacterSheetGrants.getGrants({
		state: comp.state,
		resolved,
		fnGetFeat: getFeatByUid,
		fnGetToolNames: group => _TOOL_NAMES[group],
	});

	const doChoose = (fnFilter, values) => comp.setChoice(getGrants().choices.find(fnFilter).key, values);

	const getDerived = () => CharacterSheetCalculator.getDerived({state: comp.state, resolved, grants: getGrants()});

	return {comp, resolved, getGrants, doChoose, getDerived};
};
