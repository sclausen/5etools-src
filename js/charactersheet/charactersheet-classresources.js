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

	static getResources ({classes, state}) {
		return classes
			.flatMap(({ent, subclass, hash, level, namesConsumed}) => [
				...this._getFromTable({groups: ent?.classTableGroups, level, namesConsumed}),
				...this._getFromTable({groups: subclass?.subclassTableGroups, level, namesConsumed}),
			]
				.map(({name, max}) => {
					const key = `${hash}:${name}`;
					return {
						key,
						name,
						className: ent.name,
						max,
						spent: Math.min(max, state.classResourcesSpent[key] || 0),
					};
				}));
	}

	static _getFromTable ({groups, level, namesConsumed}) {
		return (groups || [])
			.flatMap(group => (group.colLabels || [])
				.map((label, ix) => {
					const column = /^{@tip [^|}]+\|([^|}]+)/.exec(label)?.[1] ?? label;
					const name = namesConsumed.find(it => [it, `${it}s`, `${it} Number`].includes(column));
					const max = name ? Number(group.rows?.[level - 1]?.[ix]) : 0;
					return max ? {name: column === `${name} Number` ? name : column, max} : null;
				})
				.filter(Boolean));
	}
}
