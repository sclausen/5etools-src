import {MAX_LEVEL, MIN_MULTICLASS_SCORE, ORIGIN__CLASS} from "./charactersheet-consts.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";

export class CharacterSheetLevels {
	static getLevelMetas (state) {
		const hashToLevel = {};
		return state.levels
			.map(({id, entity: {ref, hp}}, ix) => {
				const hash = ref?.hash;
				hashToLevel[hash] = (hashToLevel[hash] || 0) + 1;
				return {id, hash, ref, hp: hp ?? null, characterLevel: ix + 1, classLevel: hashToLevel[hash]};
			});
	}

	static getClassMetas (state) {
		const levelMetas = this.getLevelMetas(state);
		return levelMetas
			.filter(it => it.classLevel === 1)
			.map(({hash, ref}, ix) => ({
				hash,
				ref,
				origin: ix ? `${ORIGIN__CLASS}:${hash}` : ORIGIN__CLASS,
				isPrimary: !ix,
				level: levelMetas.filter(it => it.hash === hash).length,
			}));
	}

	/* -------------------------------------------- */

	static _getLevel ({ref, hp = null}) {
		return {id: CryptUtil.uid(), entity: {ref, ...hp == null ? {} : {hp}}};
	}

	static getAdded ({state, ref, hp = null}) {
		if (state.levels.length >= MAX_LEVEL) return {levels: state.levels};
		return {levels: [...state.levels, this._getLevel({ref, hp})]};
	}

	static getRemovedLast ({state}) {
		return {levels: state.levels.length > 1 ? state.levels.slice(0, -1) : state.levels};
	}

	static getWithPrimary ({state, ref}) {
		if (!state.levels.length) return {levels: [this._getLevel({ref})]};

		const hashPrev = state.levels[0].entity.ref?.hash;
		if (hashPrev === ref.hash) return {levels: state.levels};

		return {
			levels: state.levels
				.map(level => level.entity.ref?.hash === hashPrev ? {id: level.id, entity: {ref}} : level),
			...state.levels.some(it => it.entity.ref?.hash === ref.hash) ? this._getWithOriginMoved({state, hash: ref.hash}) : {},
		};
	}

	static _getWithOriginMoved ({state, hash}) {
		const originPrev = `${ORIGIN__CLASS}:${hash}`;
		const getKeysMoved = obj => Object.fromEntries(
			Object.entries(obj || {})
				.map(([key, value]) => [key.startsWith(`${originPrev}:`) ? `${ORIGIN__CLASS}${key.slice(originPrev.length)}` : key, value]),
		);

		return {
			modifiers: (state.modifiers || [])
				.map(({id, entity}) => {
					const {group, key} = CharacterSheetUtil.unpackTarget(entity.target);
					return {id, entity: key === originPrev ? {...entity, target: CharacterSheetUtil.getTarget({group, key: ORIGIN__CLASS})} : entity};
				}),
			spellsPrepared: getKeysMoved(state.spellsPrepared),
			freeCastsSpent: getKeysMoved(state.freeCastsSpent),
		};
	}

	static getWithHp ({state, id, hp}) {
		return {
			levels: state.levels
				.map(level => level.id === id ? {id, entity: {ref: level.entity.ref, ...hp == null ? {} : {hp}}} : level),
		};
	}

	/* -------------------------------------------- */

	static getHpAverage (faces) { return Math.floor(faces / 2) + 1; }

	static getHpMetas ({state, classes, modCon}) {
		return this.getLevelMetas(state)
			.map(levelMeta => {
				const {hash, characterLevel, hp} = levelMeta;
				const faces = classes[hash]?.hd?.faces;
				if (!faces) return {...levelMeta, faces: null, die: 0, con: 0, total: 0};

				const die = characterLevel === 1 ? faces : Math.min(hp ?? this.getHpAverage(faces), faces);
				const total = Math.max(1, die + modCon);
				return {...levelMeta, faces, die, con: total - die, total};
			});
	}

	static getMulticlassNotes ({ents, abilities}) {
		return ents
			.filter(ent => ent?.primaryAbility?.length)
			.filter(({primaryAbility}) => !primaryAbility.some(set => Object.keys(set).every(ab => abilities[ab].score.total >= MIN_MULTICLASS_SCORE)))
			.map(({name, primaryAbility}) => {
				const ptAbilities = primaryAbility
					.map(set => Object.keys(set).map(ab => `${Parser.attAbvToFull(ab)} ${MIN_MULTICLASS_SCORE}`).join(" and "))
					.join(" or ");
				return `${name} requires ${ptAbilities}.`;
			});
	}
}
