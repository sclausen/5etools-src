import {ORIGIN__CLASS} from "./charactersheet-consts.js";

export class CharacterSheetUtil {
	static _GROUP_TO_DISPLAY = {
		"ac": "Armor Class",
		"hpMax": "Hit Point Maximum",
		"initiative": "Initiative",
		"speed": "Speed",
		"passivePerception": "Passive Perception",
		"weaponAttack": "Weapon Attack",
		"weaponDamage": "Weapon Damage",
		"spellDc": "Spell Save DC",
		"spellAttack": "Spell Attack",
	};

	static _GROUP_TO_DISPLAY_ALL = {
		"save": "All Saving Throws",
		"skill": "All Skills",
		"weaponAttack": "All Weapon Attacks",
		"weaponDamage": "All Weapon Damage",
		"spellDc": "All Spell Save DCs",
		"spellAttack": "All Spell Attacks",
	};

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

	static getCharacterName (state) { return state.name.trim() || "Unnamed Character"; }

	static getNormalizedUid (uid) {
		const [name, source] = uid.toLowerCase().split("|").map(it => it.trim());
		return `${name}|${source || Parser.SRC_PHB.toLowerCase()}`;
	}

	static getProficiencyBonus (level) {
		return Math.ceil(Math.max(1, level) / 4) + 1;
	}

	static getHpCurrent ({state, hpMax}) {
		const max = Math.max(0, hpMax);
		return state.hpCurrent == null ? max : Math.max(0, Math.min(state.hpCurrent, max));
	}

	static isSpellAvailable ({entity, state}) {
		return entity.sourceKey !== ORIGIN__CLASS || state.levels.some(it => it.entity.ref?.hash === entity.classHash);
	}

	static isClassOrigin (origin) { return origin === ORIGIN__CLASS || origin.startsWith(`${ORIGIN__CLASS}:`); }

	static getSubclassUid (ent) { return `${ent.shortName}|${ent.source}`.toLowerCase(); }

	static isAbilityScoreImprovement (feature) { return /^ability score improvement\b/i.test(feature.name || ""); }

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

	static getGroupDisplayAll (group) { return this._GROUP_TO_DISPLAY_ALL[group] || this._GROUP_TO_DISPLAY[group]; }

	static getTargetDisplay ({target, state, derived}) {
		const {group, key} = this.unpackTarget(target);
		if (key == null) return this.getGroupDisplayAll(group) || target;

		switch (group) {
			case "ability": return `${Parser.attAbvToFull(key)} Score`;
			case "save": return `${Parser.attAbvToFull(key)} Saving Throw`;
			case "skill": return key.toTitleCase();
			case "weaponAttack": return this._getTargetDisplay_weapon({state, key, suffix: "Attack"}) || this._GROUP_TO_DISPLAY[group];
			case "weaponDamage": return this._getTargetDisplay_weapon({state, key, suffix: "Damage"}) || this._GROUP_TO_DISPLAY[group];
			default: return [derived.spellcasting.find(it => it.sourceKey === key)?.name, this._GROUP_TO_DISPLAY[group] || target].filter(Boolean).join(" ");
		}
	}

	static _getTargetDisplay_weapon ({state, key, suffix}) {
		const item = state.inventory.find(it => it.id === key);
		return item ? `${item.entity.name} ${suffix}` : null;
	}
}
