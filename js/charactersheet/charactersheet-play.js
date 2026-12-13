import {MAX_CONCENTRATION_DC, MIN_CONCENTRATION_DC, RECHARGE__REST_LONG, RECHARGE__REST_SHORT} from "./charactersheet-consts.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";

export class CharacterSheetPlay {
	static getAmount (raw) {
		const num = Math.floor(Number(`${raw}`.trim()));
		return Number.isFinite(num) && num > 0 ? num : null;
	}

	/* -------------------------------------------- */

	static _getHpCurrent ({state, derived}) { return CharacterSheetUtil.getHpCurrent({state, hpMax: derived.hpMax.total}); }

	static _getHpStored ({derived, value}) {
		return value >= derived.hpMax.total ? null : Math.max(0, value);
	}

	static getDamaged ({state, derived, amount}) {
		const absorbed = Math.min(state.hpTemp, amount);
		return {
			hpTemp: state.hpTemp - absorbed,
			hpCurrent: this._getHpStored({derived, value: this._getHpCurrent({state, derived}) - (amount - absorbed)}),
		};
	}

	static getHealed ({state, derived, amount}) {
		return this.getWithHpCurrent({state, derived, value: this._getHpCurrent({state, derived}) + amount});
	}

	static getWithHpCurrent ({state, derived, value}) {
		return {
			hpCurrent: this._getHpStored({derived, value}),
			...value > 0 && derived.hpMax.total > 0 && this._getHpCurrent({state, derived}) === 0 ? this._getDeathSavesCleared() : {},
		};
	}

	static getWithHpTemp ({state, amount}) {
		return {hpTemp: Math.max(state.hpTemp, amount)};
	}

	static getDamageNotes ({state, derived, amount}) {
		const taken = amount - Math.min(state.hpTemp, amount);
		const hpCurrent = this._getHpCurrent({state, derived});

		if (hpCurrent === 0) return taken ? ["Damage at 0 Hit Points counts as a failed Death Save, or two on a Critical Hit."] : [];

		const concentration = state.concentration.trim();
		if (!concentration) return [];

		if (taken >= hpCurrent) return [`Concentration on ${concentration} ends at 0 Hit Points.`];

		const dc = Math.min(MAX_CONCENTRATION_DC, Math.max(MIN_CONCENTRATION_DC, Math.floor(amount / 2)));
		return [`Concentrating on ${concentration}: DC ${dc} Constitution saving throw.`];
	}

	/* -------------------------------------------- */

	static getHitDiceRemaining ({state, derived}) {
		return Math.max(0, derived.level - state.hitDiceSpent);
	}

	static getHitDieFormula ({derived}) {
		if (!derived.hitDiceFaces) return null;
		const {mod} = derived.abilities.con;
		return `1d${derived.hitDiceFaces}${mod ? ` ${mod < 0 ? "-" : "+"} ${Math.abs(mod)}` : ""}`;
	}

	static isCanSpendHitDie ({state, derived}) {
		return !!derived.hitDiceFaces
			&& this._getHpCurrent({state, derived}) < derived.hpMax.total
			&& this.getHitDiceRemaining({state, derived}) > 0;
	}

	static isValidHitDieTotal ({derived, total}) {
		return total >= 1 + derived.abilities.con.mod;
	}

	static getHitDieSpent ({state, derived, total}) {
		return {
			...this.getHealed({state, derived, amount: Math.max(1, Math.floor(total))}),
			hitDiceSpent: state.hitDiceSpent + 1,
		};
	}

	/* -------------------------------------------- */

	static _getDeathSavesCleared () { return {deathSavesSuccess: 0, deathSavesFailure: 0}; }

	static _getResourcesRecharged ({state, recharges}) {
		return state.resources
			.map(({id, entity}) => ({id, entity: recharges.includes(entity.recharge) ? {...entity, spent: 0} : entity}));
	}

	static getShortRest ({state, grants}) {
		const keysRecharged = grants.spells
			.filter(({freeCasts}) => freeCasts?.recharge === RECHARGE__REST_SHORT)
			.map(it => this.getFreeCastsKey(it));

		return {
			resources: this._getResourcesRecharged({state, recharges: [RECHARGE__REST_SHORT]}),
			pactSlotsSpent: 0,
			freeCastsSpent: Object.fromEntries(
				Object.entries(state.freeCastsSpent)
					.filter(([key]) => !keysRecharged.includes(key)),
			),
		};
	}

	static getLongRest ({state}) {
		return {
			hpCurrent: null,
			hpTemp: 0,
			hitDiceSpent: 0,
			slotsSpent: {},
			pactSlotsSpent: 0,
			freeCastsSpent: {},
			...this._getDeathSavesCleared(),
			exhaustion: Math.max(0, state.exhaustion - 1),
			resources: this._getResourcesRecharged({state, recharges: [RECHARGE__REST_SHORT, RECHARGE__REST_LONG]}),
		};
	}

	static getFreeCastsKey ({sourceKey, uid}) { return `${sourceKey}:${uid}`; }
}
