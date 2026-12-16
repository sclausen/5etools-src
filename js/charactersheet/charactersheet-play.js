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
		const ptRollMode = derived.concentration?.rollMode ? ` with ${derived.concentration.rollMode > 0 ? "Advantage" : "Disadvantage"}` : "";
		return [`Concentrating on ${concentration}: DC ${dc} Constitution saving throw${ptRollMode}.`];
	}

	/* -------------------------------------------- */

	static _getHitDie ({derived, classHash}) { return derived.hitDice.find(it => it.classHash === classHash) || null; }

	static getHitDiceRemaining ({state, derived, classHash}) {
		const hitDie = this._getHitDie({derived, classHash});
		return hitDie ? Math.max(0, hitDie.total - (state.hitDiceSpent[classHash] || 0)) : 0;
	}

	static getHitDieFormula ({derived, classHash}) {
		const hitDie = this._getHitDie({derived, classHash});
		if (!hitDie) return null;
		const {mod} = derived.abilities.con;
		return `1d${hitDie.faces}${mod ? ` ${mod < 0 ? "-" : "+"} ${Math.abs(mod)}` : ""}`;
	}

	static isCanSpendHitDie ({state, derived, classHash}) {
		return this._getHpCurrent({state, derived}) < derived.hpMax.total
			&& this.getHitDiceRemaining({state, derived, classHash}) > 0;
	}

	static isValidHitDieTotal ({derived, total}) {
		return total >= 1 + derived.abilities.con.mod;
	}

	static getHitDieSpent ({state, derived, total, classHash}) {
		return {
			...this.getHealed({state, derived, amount: Math.max(1, Math.floor(total))}),
			hitDiceSpent: {...state.hitDiceSpent, [classHash]: (state.hitDiceSpent[classHash] || 0) + 1},
		};
	}

	/* -------------------------------------------- */

	static _getDeathSavesCleared () { return {deathSavesSuccess: 0, deathSavesFailure: 0}; }

	static _getResourcesRecharged ({state, recharges}) {
		return state.resources
			.map(({id, entity}) => ({id, entity: recharges.includes(entity.recharge) ? {...entity, spent: 0} : entity}));
	}

	static _getClassResourcesAfterShortRest ({state, derived}) {
		const keyToAmount = derived.resources.mergeMap(({key, rechargeShort}) => ({[key]: rechargeShort === "all" ? Infinity : rechargeShort || 0}));
		return Object.fromEntries(
			Object.entries(state.classResourcesSpent)
				.map(([key, spent]) => [key, Math.max(0, spent - (keyToAmount[key] || 0))])
				.filter(([, spent]) => spent),
		);
	}

	static _DURATION_MAX_SHORT_REST = 60 * 60;

	static _getEffectsActiveAfterShortRest ({state}) {
		const effectsActive = Object.fromEntries(
			Object.entries(state.effectsActive || {})
				.filter(([, {durationSeconds}]) => !durationSeconds || durationSeconds > this._DURATION_MAX_SHORT_REST),
		);
		const isConcentrationEnded = Object.values(state.effectsActive || {}).some(it => it.isConcentration)
			&& !Object.values(effectsActive).some(it => it.isConcentration);
		return {effectsActive, ...isConcentrationEnded ? {concentration: ""} : {}};
	}

	static _getConcentrationClearedIfEffect ({state}) {
		return Object.values(state.effectsActive || {}).some(it => it.isConcentration) ? {concentration: ""} : {};
	}

	static getEffectActivated ({state, effect, isConcentration = false, concentrationName = null}) {
		const effectsActive = Object.fromEntries(
			Object.entries(state.effectsActive || {})
				.filter(([, it]) => !isConcentration || !it.isConcentration),
		);
		effectsActive[effect.id] = {
			key: effect.key,
			...effect.durationSeconds ? {durationSeconds: effect.durationSeconds} : {},
			...isConcentration ? {isConcentration: true, nameConcentration: concentrationName} : {},
		};
		return {effectsActive, ...isConcentration ? {concentration: concentrationName} : {}};
	}

	static getEffectEnded ({state, id}) {
		const meta = state.effectsActive?.[id];
		const effectsActive = Object.fromEntries(Object.entries(state.effectsActive || {}).filter(([idOther]) => idOther !== id));
		const isConcentrationEnded = meta?.isConcentration && !Object.values(effectsActive).some(it => it.isConcentration);
		return {effectsActive, ...isConcentrationEnded ? {concentration: ""} : {}};
	}

	static getConcentrationChanged ({state, concentration}) {
		const name = concentration.trim();
		return {
			effectsActive: Object.fromEntries(
				Object.entries(state.effectsActive || {})
					.filter(([, it]) => !it.isConcentration || (name && it.nameConcentration === name)),
			),
		};
	}

	static getPruneMeta (ctx) {
		if (!ctx) return null;
		return {
			keysChoice: ctx.grants.choices.map(it => it.key),
			idsEffect: ctx.grants.effectsSwitchable.map(it => it.id),
		};
	}

	static getPruned ({state, ctx, meta}) {
		if (!meta) return null;

		const keysChoiceNow = new Set(ctx.grants.choices.map(it => it.key));
		const keysChoiceLost = new Set(meta.keysChoice.filter(it => !keysChoiceNow.has(it)));
		const idsEffectNow = new Set(ctx.grants.effectsSwitchable.map(it => it.id));
		const idsEffectLost = new Set(meta.idsEffect.filter(it => !idsEffectNow.has(it)));

		const choices = Object.fromEntries(Object.entries(state.choices).filter(([key]) => !keysChoiceLost.has(key)));
		const effectsActive = Object.fromEntries(Object.entries(state.effectsActive || {}).filter(([id]) => !idsEffectLost.has(id)));

		const isChangedChoices = Object.keys(choices).length !== Object.keys(state.choices).length;
		const isChangedEffects = Object.keys(effectsActive).length !== Object.keys(state.effectsActive || {}).length;
		if (!isChangedChoices && !isChangedEffects) return null;

		return {
			...isChangedChoices ? {choices} : {},
			...isChangedEffects ? {effectsActive} : {},
		};
	}

	static getActivityUseProblem ({derived, activity}) {
		const resourceEmpty = activity.consumes
			.filter(({amount}) => amount > 0)
			.map(({resourceKey, amount}) => ({resource: derived.resources.find(it => it.key === resourceKey), amount}))
			.find(({resource, amount}) => resource && resource.max - resource.spent < amount)?.resource;
		return resourceEmpty ? `Not enough ${resourceEmpty.name} left.` : null;
	}

	static getActivityUsed ({state, derived, activity}) {
		const classResourcesSpent = {...state.classResourcesSpent};
		activity.consumes.forEach(({resourceKey, amount}) => {
			const resource = derived.resources.find(it => it.key === resourceKey);
			if (!resource) return;
			classResourcesSpent[resourceKey] = Math.max(0, Math.min(resource.max, (classResourcesSpent[resourceKey] ?? resource.spent) + amount));
		});
		return {
			...activity.consumes.length ? {classResourcesSpent} : {},
			...activity.effectsSwitchable.length
				? activity.effectsSwitchable.reduce((out, effect) => ({...out, ...this.getEffectActivated({state: {...state, ...out}, effect})}), {})
				: {},
		};
	}

	static getRechargeDisplay ({rechargeShort, isRechargeLong}) {
		if (rechargeShort === "all") return "Short Rest";
		if (rechargeShort) return `Long Rest, ${rechargeShort} per Short Rest`;
		return isRechargeLong ? "Long Rest" : null;
	}

	static getShortRest ({state, grants, derived}) {
		const keysRecharged = grants.spells
			.filter(({freeCasts}) => freeCasts?.recharge === RECHARGE__REST_SHORT)
			.map(it => this.getSpellKey(it));

		return {
			resources: this._getResourcesRecharged({state, recharges: [RECHARGE__REST_SHORT]}),
			classResourcesSpent: this._getClassResourcesAfterShortRest({state, derived}),
			...this._getEffectsActiveAfterShortRest({state}),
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
			hitDiceSpent: {},
			slotsSpent: {},
			pactSlotsSpent: 0,
			freeCastsSpent: {},
			classResourcesSpent: {},
			effectsActive: {},
			...this._getConcentrationClearedIfEffect({state}),
			...this._getDeathSavesCleared(),
			exhaustion: Math.max(0, state.exhaustion - 1),
			resources: this._getResourcesRecharged({state, recharges: [RECHARGE__REST_SHORT, RECHARGE__REST_LONG]}),
		};
	}

	static getSpellKey ({sourceKey, uid}) { return `${sourceKey}:${uid}`; }
}
