import {CharacterSheetFoundry} from "./charactersheet-foundry.js";

export class CharacterSheetClassResources {
	static _ENT_TO_CONSUMED = new WeakMap();

	static _getConsumedNames (ent) {
		if (!this._ENT_TO_CONSUMED.has(ent)) {
			const names = new Set();
			MiscUtil.getWalker({isNoModification: true})
				.walk(ent.classFeatures || ent.subclassFeatures || [], {
					object: obj => {
						if (obj.consumes?.name) names.add(obj.consumes.name);
					},
				});
			this._ENT_TO_CONSUMED.set(ent, [...names]);
		}
		return this._ENT_TO_CONSUMED.get(ent);
	}

	static getConsumedNames (ents) {
		return ents
			.filter(Boolean)
			.flatMap(ent => this._getConsumedNames(ent))
			.unique();
	}

	static getResources ({classes, state, defs, vars}) {
		const resourcesTable = classes
			.flatMap(({ent, subclass, hash, level, namesConsumed}) => [
				...this._getFromTable({groups: ent?.classTableGroups, level, namesConsumed}),
				...this._getFromTable({groups: subclass?.subclassTableGroups, level, namesConsumed}),
			]
				.map(({name, nameConsumed, max}) => {
					const def = defs.find(it => it.classHash === hash && it.name === nameConsumed);
					return {
						key: `${hash}:${name}`,
						name,
						className: ent.name,
						source: null,
						max,
						...def?.dice ? {name: this._getNameDice({name, dice: def.dice, def, vars})} : {},
						rechargeShort: def?.rechargeShort ?? null,
						isRechargeLong: def?.isRechargeLong ?? false,
						idDef: def?.id,
						nameConsumed,
					};
				}));

		const idsCovered = new Set(resourcesTable.map(it => it.idDef));

		return [
			...resourcesTable,
			...defs
				.filter(it => !idsCovered.has(it.id))
				.map(def => this._getFromDef({def, vars}))
				.filter(Boolean),
		]
			.map(it => ({...it, spent: Math.min(it.max, state.classResourcesSpent[it.key] || 0)}));
	}

	static _getNameDice ({name, dice, def: {level}, vars}) {
		const faces = dice ? CharacterSheetFoundry.getEvaluated({formula: dice.slice(1), vars: {...vars, level}}) : null;
		return faces ? `${name} (d${faces})` : name;
	}

	static _getFromDef ({def: {id, name, source, className, level, formulaMax, dice, rechargeShort, isRechargeLong}, vars}) {
		const varsDef = {...vars, level};
		const max = CharacterSheetFoundry.getEvaluated({formula: formulaMax, vars: varsDef});
		if (!(max > 0)) return null;

		return {
			key: `resource:${id}`,
			idDef: id,
			nameConsumed: name,
			name: this._getNameDice({name, dice, def: {level}, vars}),
			className,
			source,
			max,
			rechargeShort,
			isRechargeLong,
		};
	}

	static _getFromTable ({groups, level, namesConsumed}) {
		return (groups || [])
			.flatMap(group => (group.colLabels || [])
				.map((label, ix) => {
					const column = /^{@tip [^|}]+\|([^|}]+)/.exec(label)?.[1] ?? label;
					const name = namesConsumed.find(it => [it, `${it}s`, `${it} Number`].includes(column));
					const max = name ? Number(group.rows?.[level - 1]?.[ix]) : 0;
					return max ? {name: column === `${name} Number` ? name : column, nameConsumed: name, max} : null;
				})
				.filter(Boolean));
	}
}
