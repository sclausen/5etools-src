export class CharacterSheetStatgen {
	static _SCORE_DEFAULT = 10;

	static _PROPS_DERIVED = new Set([
		"common_pulseAsi",
		"common_isPreviewRace",
		"common_isPreviewBackground",
		...Parser.ABIL_ABVS.map(ab => `common_export_${ab}`),
	]);

	static _MODE_TO_FN_PROP = {
		"rolled": ab => `rolled_${ab}_abilSelectedRollIx`,
		"array": ab => `array_${ab}_abilSelectedScoreIx`,
		"manual": ab => `manual_${ab}_abilValue`,
	};

	static _isAssigned ({saved, ab}) {
		const fnProp = this._MODE_TO_FN_PROP[saved.mode];
		return !fnProp || saved.state[fnProp(ab)] != null;
	}

	static getPicks (state) {
		return {
			common_ixAbilityScoreSetBackground: state.common_ixAbilityScoreSetBackground || 0,
			common_backgroundChoiceMetasWeighted: [...state.common_backgroundChoiceMetasWeighted || []],
			common_backgroundChoiceMetasFrom: [...state.common_backgroundChoiceMetasFrom || []],
		};
	}

	static _getPicksTotal ({state, ab}) {
		return [...state.common_backgroundChoiceMetasWeighted || [], ...state.common_backgroundChoiceMetasFrom || []]
			.filter(it => it.ability === ab)
			.map(it => it.amount)
			.sum();
	}

	static getAbilityScores ({saved, totals, isBackgroundMissing = false}) {
		return Parser.ABIL_ABVS
			.mergeMap(ab => ({
				[ab]: totals[ab]
					+ (this._isAssigned({saved, ab}) ? 0 : this._SCORE_DEFAULT)
					+ (isBackgroundMissing ? this._getPicksTotal({state: saved.state, ab}) : 0),
			}));
	}

	static isComplete ({saved, background}) {
		if (!saved) return false;
		if (!Parser.ABIL_ABVS.every(ab => this._isAssigned({saved, ab}))) return false;

		const choose = background?.ability?.[saved.state.common_ixAbilityScoreSetBackground || 0]?.choose;
		return (saved.state.common_backgroundChoiceMetasWeighted || []).length >= (choose?.weighted?.weights?.length || 0)
			&& (saved.state.common_backgroundChoiceMetasFrom || []).length >= (choose?.from ? choose.count || 1 : 0);
	}

	static _getComparable ({state, mode}) {
		return {
			mode,
			state: Object.fromEntries(Object.entries(state).filter(([k]) => !this._PROPS_DERIVED.has(k))),
		};
	}

	static isEqual (a, b) {
		return CollectionUtil.deepEquals(this._getComparable(a), this._getComparable(b));
	}
}
