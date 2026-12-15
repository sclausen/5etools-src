import {PAGE__CLASS_FEATURE, PAGE__SUBCLASS_FEATURE} from "./charactersheet-consts.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";

export class CharacterSheetFoundry {
	static async pGetLookup () {
		const [dataClass, dataFeats, dataOptionalfeatures, dataRaces, dataItems] = await Promise.all(
			["class/foundry.json", "foundry-feats.json", "foundry-optionalfeatures.json", "foundry-races.json", "foundry-items.json"]
				.map(path => DataUtil.loadJSON(`${Renderer.get().baseUrl}data/${path}`)),
		);

		const out = {};
		const add = ({key, entry, page, ent = entry}) => {
			const effects = this.getEffects(entry);
			const weaponEffects = this.getWeaponEffects(entry);
			const scales = this.getScales(entry);
			const resources = this.getResources(entry);
			if (!entry.entryData && !effects.length && !weaponEffects.length && !scales.length && !resources.length) return;

			const meta = out[key] ||= {entryData: null, effects: [], scales: [], resources: []};
			meta.entryData ||= entry.entryData || null;
			meta.scales.push(...scales);

			if (!page) return;
			const id = `${key}:${entry.name.toLowerCase()}`;
			const source = {name: entry.name, ref: CharacterSheetUtil.getRef({page, ent})};
			meta.effects.push(
				...effects.map(({ix, changes}) => ({id: `${id}:${ix}`, source, changes})),
				...weaponEffects.length ? [{id: `${id}:weapon`, source, changes: [], weaponEffects}] : [],
			);
			meta.resources.push(...resources.map(resource => ({id: `${id}:resource:${resource.name.toLowerCase()}`, source, ...resource})));
		};

		dataClass.class.forEach(entry => add({key: CharacterSheetUtil.getEntityKey({prop: "class", ent: entry}), entry}));
		dataClass.subclass.forEach(entry => add({key: CharacterSheetUtil.getSubclassKey(entry), entry}));

		dataClass.classFeature.forEach(entry => add({key: CharacterSheetUtil.getFeatureKey(entry), entry, page: PAGE__CLASS_FEATURE}));
		dataClass.subclassFeature.forEach(entry => add({key: CharacterSheetUtil.getFeatureKey(entry), entry, page: PAGE__SUBCLASS_FEATURE}));
		dataFeats.feat.forEach(entry => add({key: CharacterSheetUtil.getEntityKey({prop: "feat", ent: entry}), entry, page: UrlUtil.PG_FEATS}));
		dataOptionalfeatures.optionalfeature.forEach(entry => add({key: CharacterSheetUtil.getEntityKey({prop: "optionalfeature", ent: entry}), entry, page: UrlUtil.PG_OPT_FEATURES}));
		dataRaces.raceFeature.forEach(entry => {
			const ent = {name: entry.raceName, source: entry.raceSource};
			add({key: CharacterSheetUtil.getEntityKey({prop: "race", ent}), entry, page: UrlUtil.PG_RACES, ent});
		});

		dataItems.item.forEach(entry => {
			const abilityMax = this.getAbilityMax(entry);
			const key = CharacterSheetUtil.getEntityKey({prop: "item", ent: entry});
			const source = {name: entry.name, ref: CharacterSheetUtil.getRef({page: UrlUtil.PG_ITEMS, ent: entry})};
			const effects = this.getEffects(entry).map(({ix, changes}) => ({id: `${key}:${ix}`, source, changes}));
			if (Object.keys(abilityMax).length || effects.length) out[key] = {abilityMax, effects};
		});

		return out;
	}

	static getAbilityMax ({effects}) {
		return (effects || [])
			.flatMap(it => it.changes || [])
			.map(({key, value}) => [/^system\.abilities\.([a-z]{3})\.max$/.exec(key)?.[1], Number(value)])
			.filter(([ab, value]) => Parser.ABIL_ABVS.includes(ab) && value)
			.mergeMap(([ab, value]) => ({[ab]: value}));
	}

	/* -------------------------------------------- */

	static _isTimed ({duration}) {
		return ["value", "seconds", "rounds", "turns", "expiry"].some(prop => duration?.[prop] != null);
	}

	static getEffects ({activities, effects, isIgnored}) {
		if (isIgnored) return [];

		const idsActivity = new Set(
			(activities || [])
				.filter(({type, activation}) => type !== "utility" || activation?.type)
				.flatMap(activity => activity.effects || [])
				.flatMap(({foundryId, riders}) => [foundryId, ...(riders?.effect || []).map(it => it.foundryId)])
				.filter(Boolean),
		);

		const out = (effects || [])
			.map((effect, ix) => ({effect, ix}))
			.filter(({effect}) => effect.transfer
				&& !effect.disabled
				&& !effect.statuses?.length
				&& !this._isTimed(effect)
				&& !idsActivity.has(effect.foundryId))
			.map(({effect, ix}) => ({ix, changes: (effect.changes || []).map(({key, mode, value}) => ({key, mode, value: `${value}`}))}))
			.filter(({changes}) => changes.length);

		const keys = out.flatMap(({changes}) => changes.map(it => it.key).unique());
		return keys.length === keys.unique().length ? out : [];
	}

	/* -------------------------------------------- */

	static _getSlug (name) { return name.toLowerCase().replace(/[^a-z0-9]+/g, "-"); }

	static getScales ({name, identifier, advancement}) {
		return (advancement || [])
			.filter(({type, title, configuration}) => type === "ScaleValue" && (configuration?.identifier || title))
			.map(({title, configuration: {identifier: identifierScale, type, scale}}) => ({
				path: ["scale", identifier || this._getSlug(name), identifierScale || this._getSlug(title)].join("."),
				levelToValue: Object.entries(scale)
					.map(([level, {number, faces, value}]) => [Number(level), type === "dice" ? faces ? `${number || 1}d${faces}` : null : value])
					.filter(([, value]) => value != null),
			}));
	}

	static getScaleVars ({scales, level}) {
		return scales
			.map(({path, levelToValue}) => [path, levelToValue.filter(([levelMin]) => levelMin <= level).at(-1)?.[1]])
			.filter(([, value]) => value != null)
			.mergeMap(([path, value]) => ({[path]: value}));
	}

	/* -------------------------------------------- */

	static getWeaponEffects ({activities, effects, isIgnored}) {
		if (isIgnored) return [];

		return (activities || [])
			.filter(it => it.type === "enchant" && it.restrictions?.type === "weapon" && !this._isTimed(it))
			.flatMap(({restrictions: {categories = [], properties = []}, effects: effectRefs}) => (effects || [])
				.filter(effect => (effectRefs || []).some(it => it.foundryId === effect.foundryId) && !this._isTimed(effect))
				.map(({changes = []}) => ({
					categories,
					properties,
					isFinesse: changes.some(it => it.key === "system.properties" && it.value === "fin"),
					formulaDamage: changes.find(it => it.key === "system.damage.base.custom.formula")?.value.replace(/\s*\+\s*@mod\b/, "") ?? null,
				}))
				.filter(({isFinesse, formulaDamage}) => isFinesse || formulaDamage));
	}

	/* -------------------------------------------- */

	static _getFormulaNormalized (formula) {
		return `${formula}`.replace(/<\$level\$>/g, "@level").replace(/\bPB\b/g, "@prof");
	}

	static _getRecharge (recoveries) {
		const recoveryShort = recoveries.find(it => it.period === "sr");
		return {
			rechargeShort: recoveryShort?.type === "recoverAll" ? "all" : recoveryShort?.type === "formula" ? Number(recoveryShort.formula) || null : null,
			isRechargeLong: recoveries.some(it => it.period === "lr" && it.type === "recoverAll"),
		};
	}

	static getResources ({name, system, entryData, isIgnored}) {
		if (isIgnored) return [];

		const recoveries = system?.["uses.recovery"] || [];
		const isTracker = system?.["uses.spent"] != null || recoveries.some(it => it.type === "loseAll");

		return [
			...system?.["uses.max"] && !isTracker
				? [{name, formulaMax: this._getFormulaNormalized(system["uses.max"]), dice: null, ...this._getRecharge(recoveries)}]
				: [],
			...(entryData?.resources || [])
				.filter(it => it.name && it.count)
				.map(({name, count, faces, recharge}) => ({
					name,
					formulaMax: this._getFormulaNormalized(count),
					dice: faces ? `d${this._getFormulaNormalized(faces)}` : null,
					rechargeShort: recharge === "restShort" ? "all" : null,
					isRechargeLong: ["restShort", "restLong"].includes(recharge),
				})),
		];
	}

	/* -------------------------------------------- */

	static _getResolved ({formula, vars}) {
		return formula.replace(/@([a-z]+(?:[-.][a-z]+)*)/gi, (m, path) => vars[path] ?? m);
	}

	static getDice ({formula, vars}) {
		const resolved = this._getResolved({formula, vars}).trim();
		return /^\d+d\d+$/.test(resolved) ? resolved : null;
	}

	static getEvaluated ({formula, vars}) {
		const resolved = this._getResolved({formula, vars});
		if (/[@[\]]|\dd\d/.test(resolved) || !/\d/.test(resolved)) return null;

		const value = Renderer.dice.lang.getTree3(resolved)?.tree?.evl({});
		return Number.isFinite(value) ? value : null;
	}
}
