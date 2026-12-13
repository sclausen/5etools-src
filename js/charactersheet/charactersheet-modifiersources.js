import {PAGE__CLASS_FEATURE, PAGE__SUBCLASS_FEATURE} from "./charactersheet-consts.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";

export class CharacterSheetModifierSources {
	static PAGES = [
		UrlUtil.PG_FEATS,
		UrlUtil.PG_ITEMS,
		UrlUtil.PG_SPELLS,
		UrlUtil.PG_OPT_FEATURES,
		UrlUtil.PG_RACES,
		UrlUtil.PG_BACKGROUNDS,
		PAGE__CLASS_FEATURE,
		PAGE__SUBCLASS_FEATURE,
	];

	static getSource ({ref, ent = null}) { return {name: ent?._displayName || ref.name, ref}; }

	static _getSourceEnt ({page, ent}) { return this.getSource({ref: CharacterSheetUtil.getRef({page, ent}), ent}); }

	static _getUnique (sources) {
		const seen = new Set();
		return sources
			.filter(({name, ref}) => {
				const key = ref ? `${ref.page}#${ref.hash}` : name;
				if (seen.has(key)) return false;
				seen.add(key);
				return true;
			});
	}

	static _getSorted (sources) {
		return this._getUnique(sources).sort((a, b) => SortUtil.ascSortLower(a.name, b.name));
	}

	static _getFeatures ({featuresByLevel, level}) {
		return (featuresByLevel || [])
			.flatMap((features, ix) => features.filter(it => (it.level ?? ix + 1) <= level));
	}

	static _getSourcesClass ({cls, level}) {
		return this._getUnique(
			this._getFeatures({featuresByLevel: cls?.classFeatures, level})
				.filter(it => !it.gainSubclassFeature && !CharacterSheetUtil.isAbilityScoreImprovement(it))
				.map(ent => this._getSourceEnt({page: PAGE__CLASS_FEATURE, ent})),
		);
	}

	static _getSourcesSubclass ({subclass, level}) {
		const out = [];
		MiscUtil.getWalker({isNoModification: true})
			.walk(this._getFeatures({featuresByLevel: subclass?.subclassFeatures, level}), {
				object: obj => {
					if (obj.name && obj.source && obj.subclassShortName) out.push(this._getSourceEnt({page: PAGE__SUBCLASS_FEATURE, ent: obj}));
				},
			});
		return this._getUnique(out);
	}

	static getGroups ({state, resolved, grants, spells, optionalfeatures}) {
		const {species, background} = resolved;

		return [
			{
				name: "Feats",
				sources: this._getSorted(
					grants.feats
						.filter(({ent}) => ent)
						.map(({ent}) => this._getSourceEnt({page: UrlUtil.PG_FEATS, ent})),
				),
			},
			{
				name: "Items",
				sources: this._getSorted(
					state.inventory
						.map(({id, entity: {name, ref}}) => ref ? this.getSource({ref, ent: resolved.items[id]}) : {name, ref: null}),
				),
			},
			{
				name: "Spells",
				sources: this._getSorted(spells.map(({ref, ent}) => this.getSource({ref, ent}))),
			},
			...grants.classes
				.flatMap(({ent, subclass, subclassName, level}) => [
					{name: ent?.name, sources: this._getSourcesClass({cls: ent, level})},
					{name: subclassName, sources: this._getSourcesSubclass({subclass, level})},
				]),
			{
				name: "Options",
				sources: this._getSorted(
					Object.values(optionalfeatures)
						.filter(Boolean)
						.map(ent => this._getSourceEnt({page: UrlUtil.PG_OPT_FEATURES, ent})),
				),
			},
			{
				name: "Origin",
				sources: [
					species ? this._getSourceEnt({page: UrlUtil.PG_RACES, ent: species}) : null,
					background ? this._getSourceEnt({page: UrlUtil.PG_BACKGROUNDS, ent: background}) : null,
				]
					.filter(Boolean),
			},
			{
				name: "Custom Features",
				sources: this._getSorted(state.customFeatures.map(({entity: {name}}) => ({name, ref: null}))),
			},
		]
			.filter(({sources}) => sources.length);
	}
}
