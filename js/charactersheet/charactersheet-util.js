import {ORIGIN__CLASS} from "./charactersheet-consts.js";

export class CharacterSheetUtil {
	static getRef ({page, ent}) {
		return {
			page,
			source: SourceUtil.getEntitySource(ent),
			hash: UrlUtil.URL_TO_HASH_BUILDER[page](ent),
			name: ent.name,
		};
	}

	static getRefDisplayName ({ref, ent}) {
		if (ent) return ent._displayName || ent.name;
		return `${ref?.name || "(Unknown)"} (not found)`;
	}

	static getNormalizedUid (uid) {
		const [name, source] = uid.toLowerCase().split("|").map(it => it.trim());
		return `${name}|${source || Parser.SRC_PHB.toLowerCase()}`;
	}

	static getProficiencyBonus (level) {
		return Math.ceil(Math.max(1, level) / 4) + 1;
	}

	static isSpellAvailable ({entity, state}) {
		return entity.sourceKey !== ORIGIN__CLASS || entity.classHash === state.levels[0]?.entity.ref?.hash;
	}

	static isOptionalfeatureOptions ({cls, options}) {
		return !!cls.optionalfeatureProgression && !options.entries?.some(it => it?.className);
	}

	/* -------------------------------------------- */

	static getTarget ({group, key = null}) {
		return key == null ? group : `${group}:${key}`;
	}

	static unpackTarget (target) {
		const ixSep = target.indexOf(":");
		if (!~ixSep) return {group: target, key: null};
		return {
			group: target.slice(0, ixSep),
			key: target.slice(ixSep + 1),
		};
	}
}
