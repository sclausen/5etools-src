import {PAGE__CLASS_FEATURE, PAGE__SUBCLASS_FEATURE} from "./charactersheet-consts.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";

export class CharacterSheetFoundry {
	static async pGetLookup () {
		const [dataClass, dataFeats, dataOptionalfeatures, dataRaces, dataItems, dataSpells] = await Promise.all(
			["class/foundry.json", "foundry-feats.json", "foundry-optionalfeatures.json", "foundry-races.json", "foundry-items.json", "spells/foundry.json"]
				.map(path => DataUtil.loadJSON(`${Renderer.get().baseUrl}data/${path}`)),
		);

		const out = {};
		const add = ({key, entry, page, ent = entry, pathScaleDice = null}) => {
			const effects = this.getEffects(entry);
			const weaponEffects = this.getWeaponEffects(entry);
			const scales = this.getScales(entry);
			const resources = this.getResources(entry)
				.map(resource => resource.dice && pathScaleDice ? {...resource, dice: `d@${pathScaleDice}.faces`} : resource);
			const isActive = page && (entry.effects?.length || entry.activities?.length);
			if (!entry.entryData && !effects.length && !weaponEffects.length && !scales.length && !resources.length && !isActive) return;

			const meta = getMeta(key);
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
			this._doAddActive({meta, key, id, entry, source, idsResource: meta.resources.filter(it => it.source === source).map(it => it.id)});
		};
		const getMeta = key => out[key] ||= {entryData: null, effects: [], scales: [], resources: [], effectsSwitchable: [], activities: []};

		dataClass.class.forEach(entry => add({key: CharacterSheetUtil.getEntityKey({prop: "class", ent: entry}), entry}));
		dataClass.subclass.forEach(entry => add({key: CharacterSheetUtil.getSubclassKey(entry), entry}));

		dataClass.classFeature.forEach(entry => add({key: CharacterSheetUtil.getFeatureKey(entry), entry, page: PAGE__CLASS_FEATURE}));
		const subclassKeyToPathScaleDice = dataClass.subclass
			.map(entry => [CharacterSheetUtil.getSubclassKey(entry), this.getScales(entry).filter(({levelToValue}) => levelToValue.length && levelToValue.every(([, value]) => /^\d+d\d+$/.test(value)))])
			.filter(([, scales]) => scales.length === 1)
			.mergeMap(([key, [{path}]]) => ({[key]: path}));
		dataClass.subclassFeature.forEach(entry => add({
			key: CharacterSheetUtil.getFeatureKey(entry),
			entry,
			page: PAGE__SUBCLASS_FEATURE,
			pathScaleDice: subclassKeyToPathScaleDice[CharacterSheetUtil.getSubclassKey({className: entry.className, classSource: entry.classSource, shortName: entry.subclassShortName, source: entry.subclassSource})],
		}));
		dataFeats.feat.forEach(entry => add({key: CharacterSheetUtil.getEntityKey({prop: "feat", ent: entry}), entry, page: UrlUtil.PG_FEATS}));
		dataOptionalfeatures.optionalfeature.forEach(entry => add({key: CharacterSheetUtil.getEntityKey({prop: "optionalfeature", ent: entry}), entry, page: UrlUtil.PG_OPT_FEATURES}));
		dataRaces.raceFeature.forEach(entry => {
			const ent = {name: entry.raceName, source: entry.raceSource};
			add({key: CharacterSheetUtil.getEntityKey({prop: "race", ent}), entry, page: UrlUtil.PG_RACES, ent});
		});

		[["item", dataItems.item], ["magicvariant", dataItems.magicvariant || []]].forEach(([prop, entries]) => entries.forEach(entry => {
			const abilityMax = this.getAbilityMax(entry);
			const key = CharacterSheetUtil.getEntityKey({prop, ent: entry});
			const source = {name: entry.name, ref: CharacterSheetUtil.getRef({page: UrlUtil.PG_ITEMS, ent: entry})};
			const effects = this.getEffects(entry).map(({ix, changes}) => ({id: `${key}:${ix}`, source, changes}));
			const meta = getMeta(key);
			Object.assign(meta, {abilityMax, effects});
			meta.resources.push(...this.getResources(entry).map(resource => ({id: `${key}:resource:${resource.name.toLowerCase()}`, source, ...resource})));
			this._doAddActive({meta, key, id: key, entry, source, idsResource: meta.resources.map(it => it.id), isItem: true});
		}));

		dataSpells.spell.forEach(entry => {
			const key = CharacterSheetUtil.getEntityKey({prop: "spell", ent: entry});
			const source = {name: entry.name, ref: CharacterSheetUtil.getRef({page: UrlUtil.PG_SPELLS, ent: entry})};
			const meta = getMeta(key);
			meta.effectsSwitchable.push(...this.getEffectsSwitchable(entry, {isSpell: true}).map(effect => ({...effect, id: `${key}:active:${effect.idEffect}`, key, source})));
		});

		return out;
	}

	static _doAddActive ({meta, key, id, entry, source, idsResource, isItem = false}) {
		const effectsSwitchable = this.getEffectsSwitchable(entry).map(effect => ({...effect, id: `${id}:active:${effect.idEffect}`, key, source}));
		meta.effectsSwitchable.push(...effectsSwitchable);

		const foundryIdToId = effectsSwitchable.filter(it => it.foundryId).mergeMap(it => ({[it.foundryId]: it.id}));
		meta.activities.push(
			...this.getActivities(entry, {isItem})
				.map((activity, ix) => ({
					...activity,
					id: `${id}:activity:${ix}`,
					key,
					source,
					consumes: activity.consumes.map(({isOwn, name, formula}) => ({idsResource: isOwn ? idsResource : [], name, formula})),
					idsEffect: activity.foundryIdsEffect.map(it => foundryIdToId[it]).filter(Boolean),
				})),
		);
	}

	static _getDuration ({seconds, rounds, turns} = {}) {
		const secs = seconds ?? (rounds != null ? rounds * 6 : turns != null ? turns * 6 : null);
		if (!secs) return {durationSeconds: null, durationText: "Until ended"};
		if (secs >= 3600 && !(secs % 3600)) return {durationSeconds: secs, durationText: `${secs / 3600} ${secs === 3600 ? "hour" : "hours"}`};
		if (secs >= 60 && !(secs % 60)) return {durationSeconds: secs, durationText: `${secs / 60} ${secs === 60 ? "minute" : "minutes"}`};
		const roundsOut = Math.max(1, Math.round(secs / 6));
		return {durationSeconds: secs, durationText: `${roundsOut} ${roundsOut === 1 ? "round" : "rounds"}`};
	}

	static _isActivityOnSelf ({type, target}) {
		return ["utility", "heal"].includes(type) && [undefined, null, "", "self"].includes(target?.affects?.type);
	}

	static _isSpellEffectOnSelf ({effect, activities}) {
		const activitiesLinked = (activities || []).filter(activity => (activity.effects || []).some(it => it.foundryId && it.foundryId === effect.foundryId));
		return !activitiesLinked.length || activitiesLinked.some(activity => this._isActivityOnSelf(activity));
	}

	static getEffectsSwitchable ({activities, effects, isIgnored}, {isSpell = false} = {}) {
		if (isIgnored) return [];

		const idsActivity = this._getIdsEffectActivity(activities);
		const foundryIds = (effects || []).map(it => it.foundryId).filter(Boolean);
		return (effects || [])
			.map((effect, ix) => ({effect, ix}))
			.filter(({effect}) => !effect.statuses?.length
				&& (effect.changes || []).some(it => it.key?.startsWith("system."))
				&& (isSpell
					? this._isSpellEffectOnSelf({effect, activities})
					: effect.transfer && (effect.disabled || this._isTimed(effect) || idsActivity.has(effect.foundryId))))
			.map(({effect, ix}) => ({
				ix,
				idEffect: effect.foundryId && foundryIds.filter(it => it === effect.foundryId).length === 1 ? effect.foundryId : `${ix}`,
				foundryId: effect.foundryId || null,
				name: effect.name || null,
				changes: effect.changes.map(({key, mode, value}) => ({key, mode, value: `${value}`})),
				...this._getDuration(effect.duration),
			}));
	}

	static _ACTIVITY_TYPES = new Set(["attack", "save", "damage", "heal", "check", "utility"]);

	static _getFormulaPart ({number, denomination, bonus, custom}) {
		if (custom?.enabled) return custom.formula ? `${custom.formula}` : null;
		const ptDice = denomination ? `${number || 1}d${denomination}` : null;
		const ptBonus = bonus ? `${bonus}`.trim() : null;
		return [ptDice, ptBonus].filter(Boolean).join(" + ") || null;
	}

	static _getRangeText ({range, target}) {
		const template = target?.template;
		if (template?.size) return `${template.size} ${template.units || "ft"}. ${template.type || ""}`.trim();
		if (range?.value) return `${range.value}${range.long ? `/${range.long}` : ""} ${range.units || "ft"}.`;
		if (range?.units === "touch") return "Touch";
		if (target?.affects?.type === "self" || range?.units === "self") return "Self";
		return null;
	}

	static _isActivityWeaponAttack (activity) {
		return activity.type === "attack" && (activity.damage?.includeBase || activity.attack?.type?.classification === "weapon");
	}

	static getActivities ({activities, isIgnored}, {isItem = false} = {}) {
		if (isIgnored) return [];

		return (activities || [])
			.filter(activity => this._ACTIVITY_TYPES.has(activity.type) && activity.activation?.type)
			.filter(activity => !isItem || !this._isActivityWeaponAttack(activity))
			.map(activity => {
				const targetsConsume = activity.consumption?.targets || [];
				return {
					name: activity.name || null,
					type: activity.type,
					activation: {type: activity.activation.type, value: activity.activation.value ?? null, condition: activity.activation.condition || null},
					rangeText: this._getRangeText(activity),
					attack: activity.type === "attack"
						? {ability: activity.attack?.ability || null, bonus: activity.attack?.bonus || null, value: activity.attack?.type?.value || null, classification: activity.attack?.type?.classification || null}
						: null,
					save: activity.save?.ability?.length
						? {abilities: activity.save.ability, calculation: activity.save.dc?.calculation || null, formula: activity.save.dc?.formula || null}
						: null,
					check: activity.type === "check" && activity.check?.ability ? {ability: activity.check.ability} : null,
					damage: (activity.damage?.parts || [])
						.map(part => ({formula: this._getFormulaPart(part), types: part.types || []}))
						.filter(it => it.formula),
					healing: activity.healing ? {formula: this._getFormulaPart(activity.healing), types: activity.healing.types || []} : null,
					visibility: activity.visibility?.level ? {identifier: activity.visibility.identifier || null, min: activity.visibility.level.min ?? null, max: activity.visibility.level.max ?? null} : null,
					consumes: targetsConsume
						.filter(it => it.type === "itemUses")
						.map(({target, value}) => ({
							isOwn: !target,
							name: target ? target.consumes?.name || (target.uid ? `${target.uid}`.split("|")[0] : null) : null,
							formula: `${value ?? 1}`,
						}))
						.filter(it => it.isOwn || it.name),
					foundryIdsEffect: (activity.effects || []).map(it => it.foundryId).filter(Boolean),
				};
			});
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

	static _getIdsEffectActivity (activities) {
		return new Set(
			(activities || [])
				.filter(({type, activation}) => type !== "utility" || activation?.type)
				.flatMap(activity => activity.effects || [])
				.flatMap(({foundryId, riders}) => [foundryId, ...(riders?.effect || []).map(it => it.foundryId)])
				.filter(Boolean),
		);
	}

	static getEffects ({activities, effects, isIgnored}) {
		if (isIgnored) return [];

		const idsActivity = this._getIdsEffectActivity(activities);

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
			.mergeMap(([path, value]) => {
				const [, number, faces] = /^(\d+)d(\d+)$/.exec(`${value}`) || [];
				return {
					[path]: value,
					...faces ? {[`${path}.number`]: Number(number), [`${path}.faces`]: Number(faces), [`${path}.die`]: `d${faces}`} : {},
				};
			});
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
