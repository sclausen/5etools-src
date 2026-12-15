import {RECHARGE__NONE, RECHARGE__REST_SHORT} from "./charactersheet-consts.js";
import {CharacterSheetPlay} from "./charactersheet-play.js";
import {CharacterSheetUiUtil} from "./charactersheet-ui-util.js";
import {CharacterSheetUiValue} from "./charactersheet-ui-value.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";

/** @abstract */
class _CharacterSheetUiRestModal {
	_title;
	_textDismiss = "Cancel";

	constructor ({ui}) {
		this._ui = ui;
		this._comp = ui.comp;
		this._isRolling = false;
		this._idsModifiersShown = new Set();
	}

	show () {
		const fnUpdate = ctx => this._update(ctx);

		const {eleModalInner, doClose} = UiUtil.getShowModal({
			title: this._title,
			zIndex: VeCt.Z_INDEX_BENEATH_HOVER,
			isMinHeight0: true,
			isMaxWidth640p: true,
			cbClose: () => this._ui.removeHookUpdate(fnUpdate),
		});

		const btnFinish = veT`<button class="ve-btn ve-btn-primary ve-mr-2">Finish ${this._title}</button>`
			.vee.onn("click", () => {
				this._comp.assign(this._getRested(this._getCtxLive()));
				doClose(true);
			});
		const btnDismiss = veT`<button class="ve-btn ve-btn-default">${this._textDismiss}</button>`
			.vee.onn("click", () => doClose(false));

		eleModalInner.vee.addClass("ve-charsheet__modal-value");

		const isAtZero = this._ui.ctx.derived.hpMax.total > 0 && this._ui.ctx.derived.hpCurrent === 0;

		veT(eleModalInner)`
			${isAtZero ? `<div class="ve-muted ve-italic ve-mb-2">You need at least 1 Hit Point to start a rest.</div>` : null}
			${this._getStgs()}
			<div class="ve-flex-v-center ve-flex-h-right ve-py-1 ve-mt-2">${btnFinish}${btnDismiss}</div>
		`;

		this._ui.addHookUpdate(fnUpdate);
		this._update(this._ui.ctx);
	}

	_getCtxLive () { return {...this._ui.ctx, state: this._comp.state}; }

	static _getStgList ({title, items}) {
		return veT`<div class="ve-mb-2">
			<h5 class="ve-mt-2 ve-mb-1">${title}</h5>
			<ul class="ve-mb-0">${items.map(it => `<li>${it.qq()}</li>`)}</ul>
		</div>`;
	}

	/** @abstract */
	_getStgs () { throw new Error("Unimplemented!"); }

	/** @abstract */
	_getRested (ctx) { throw new Error("Unimplemented!"); }

	/** @abstract */
	_update (ctx) { throw new Error("Unimplemented!"); }
}

class _CharacterSheetUiShortRestModal extends _CharacterSheetUiRestModal {
	_title = "Short Rest";
	_textDismiss = "Close";

	_getStgs () {
		const {state, grants, derived} = this._ui.ctx;

		this._dispHp = veT`<span></span>`;
		this._hitDice = derived.hitDice
			.map(({classHash, name}) => {
				const btn = veT`<button class="ve-btn ve-btn-xs ve-btn-default ve-ml-2">Spend Hit Die</button>`
					.vee.onn("click", () => this._pHandleClick_spend({classHash}));
				const disp = veT`<span></span>`;
				const row = CharacterSheetUiUtil.getRow({
					name: `${derived.hitDice.length > 1 ? `${name.qq()} ` : ""}Hit Dice`,
					value: veT`<div class="ve-flex-v-center">${disp}${btn}</div>`,
				});
				return {classHash, btn, disp, row};
			});

		const items = [
			derived.pactSlots ? "Pact Magic slots" : null,
			...derived.resources
				.filter(({rechargeShort}) => rechargeShort)
				.map(({name, rechargeShort}) => rechargeShort === "all" ? name : `${rechargeShort} use of ${name}`),
			...state.resources
				.filter(({entity}) => entity.recharge === RECHARGE__REST_SHORT)
				.map(({entity}) => entity.name),
			grants.spells.some(it => it.freeCasts?.recharge === RECHARGE__REST_SHORT) ? "Free casts of spells which recharge on a Short Rest" : null,
		]
			.filter(Boolean);

		return [
			CharacterSheetUiUtil.getRow({name: "Hit Points", value: this._dispHp}),
			...this._hitDice.map(it => it.row),
			items.length ? this.constructor._getStgList({title: "Regained When Finished", items}) : null,
		]
			.filter(Boolean);
	}

	async _pHandleClick_spend ({classHash}) {
		if (this._isRolling || !CharacterSheetPlay.isCanSpendHitDie({...this._getCtxLive(), classHash})) return;
		this._isRolling = true;

		try {
			const total = await Renderer.dice.pRoll2(
				CharacterSheetPlay.getHitDieFormula({...this._ui.ctx, classHash}),
				{name: CharacterSheetUtil.getCharacterName(this._comp.state), label: "Hit Die"},
				{isResultUsed: true},
			);
			if (total == null) return;
			if (!CharacterSheetPlay.isValidHitDieTotal({...this._ui.ctx, total})) return JqueryUtil.doToast({type: "danger", content: "This is less than the lowest possible roll!"});
			this._comp.assign(CharacterSheetPlay.getHitDieSpent({...this._getCtxLive(), total, classHash}));
		} finally {
			this._isRolling = false;
		}
	}

	_getRested (ctx) { return CharacterSheetPlay.getShortRest(ctx); }

	_update (ctx) {
		const {derived} = ctx;
		this._dispHp.vee.txt(`${derived.hpCurrent} / ${derived.hpMax.total}`);
		this._hitDice.forEach(({classHash, btn, disp}) => {
			const {remaining, total} = derived.hitDice.find(it => it.classHash === classHash);
			disp.vee.txt(`${remaining} / ${total} (${CharacterSheetPlay.getHitDieFormula({...ctx, classHash})})`);
			btn.vee.prop("disabled", !CharacterSheetPlay.isCanSpendHitDie({...ctx, classHash}));
		});
	}
}

class _CharacterSheetUiLongRestModal extends _CharacterSheetUiRestModal {
	_title = "Long Rest";

	_getStgs () {
		const {state} = this._ui.ctx;

		this._wrpActive = veT`<div></div>`;

		return [
			this.constructor._getStgList({
				title: "When Finished",
				items: [
					"Regain all Hit Points and Hit Dice",
					"Lose Temporary Hit Points",
					"Regain all spell slots and free casts",
					this._ui.ctx.derived.resources.length || state.resources.some(({entity}) => entity.recharge !== RECHARGE__NONE) ? "Regain all resources which recharge on a rest" : null,
					state.exhaustion ? `Reduce Exhaustion to ${state.exhaustion - 1}` : null,
					Object.keys(state.effectsActive || {}).length ? "End all active effects" : null,
					"Clear Death Saves",
				]
					.filter(Boolean),
			}),
			this._wrpActive,
		];
	}

	_getRested (ctx) { return CharacterSheetPlay.getLongRest(ctx); }

	_update ({state, derived}) {
		const rows = [
			...this._comp.state.modifiers
				.filter(({id, entity}) => entity.isActive || this._idsModifiersShown.has(id))
				.map(({id, entity}) => {
					this._idsModifiersShown.add(id);
					const cbActive = veT`<input type="checkbox" class="ve-mr-2" title="Active">`
						.vee.onn("change", () => this._comp.updateCollectionItem("modifiers", id, {isActive: cbActive.checked}));
					cbActive.checked = entity.isActive;

					return veT`<label class="ve-charsheet__row ve-flex-v-center ve-bb-1p ve-mb-0 ${entity.isActive ? "" : "ve-muted"}">
						${cbActive}
						<div class="ve-mr-2">${CharacterSheetUtil.getTargetDisplay({target: entity.target, state, derived}).qq()}</div>
						<div class="ve-bold ve-mr-2 ve-no-shrink">${CharacterSheetUiValue.getModifierDisplay(entity).qq()}</div>
						${CharacterSheetUiUtil.getDispModifierReason(entity)}
					</label>`;
				}),
			...state.conditions.map(it => CharacterSheetUiUtil.getRow({name: "Condition", value: it.toTitleCase().qq()})),
			state.concentration.trim() ? CharacterSheetUiUtil.getRow({name: "Concentrating on", value: state.concentration.qq()}) : null,
		]
			.filter(Boolean);

		this._wrpActive.vee.empty();
		if (!rows.length) return;
		veT`<div class="ve-mb-2">
			<h5 class="ve-mt-2 ve-mb-1">Still Active</h5>
			${rows}
		</div>`
			.vee.appendTo(this._wrpActive);
	}
}

export class CharacterSheetUiRest {
	static showShort ({ui}) { new _CharacterSheetUiShortRestModal({ui}).show(); }
	static showLong ({ui}) { new _CharacterSheetUiLongRestModal({ui}).show(); }
}
