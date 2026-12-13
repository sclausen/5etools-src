import {CharacterSheetLevels} from "./charactersheet-levels.js";
import {CharacterSheetUiModuleBase, CharacterSheetUiUtil} from "./charactersheet-ui-util.js";

export class CharacterSheetBuilderLevels extends CharacterSheetUiModuleBase {
	render (parent) {
		this._wrp = veT`<div></div>`.vee.appendTo(parent);
		this._fnsUpdate = [];
	}

	update ({state, resolved, derived}) {
		const hpMetas = CharacterSheetLevels.getHpMetas({state, classes: resolved.classes, modCon: derived.abilities.con.mod});

		this._doIfChanged({
			ident: "levels",
			data: state.levels.map(({id, entity}) => [id, entity.ref]),
			fn: () => {
				this._wrp.vee.empty();
				this._fnsUpdate = [];
				if (state.levels.length <= 1) return;

				const btnRemove = veT`<button class="ve-btn ve-btn-xxs ve-btn-danger" title="Remove Last Level">Remove Last Level</button>`
					.vee.onn("click", () => this._pHandleClick_remove());

				CharacterSheetUiUtil.getField({
					title: "Levels",
					clazz: "ve-mb-3 ve-no-shrink",
					controls: btnRemove,
					body: veT`<table class="ve-charsheet__table ve-w-100 stripe-even-table">
						<thead><tr>
							<th>Level</th>
							<th class="ve-text-right">Hit Die</th>
							<th class="ve-text-right" title="Constitution modifier. Each level grants at least 1 Hit Point.">CON</th>
							<th class="ve-text-right">Hit Points</th>
						</tr></thead>
						<tbody>
							${hpMetas.map((hpMeta, ix) => this._getRow({hpMeta, ix, cls: resolved.classes[hpMeta.hash]}))}
							${this._getRowTotal()}
							${this._getRowMaximum()}
						</tbody>
					</table>`,
				})
					.vee.appendTo(this._wrp);
			},
		});

		this._fnsUpdate.forEach(fn => fn({hpMetas, hpMax: derived.hpMax.total}));
	}

	_getCell ({fnGetText}) {
		const cell = veT`<td class="ve-text-right"></td>`;
		this._fnsUpdate.push(opts => cell.vee.txt(fnGetText(opts)));
		return cell;
	}

	_getRow ({hpMeta: {id, ref, hp, faces, characterLevel, classLevel}, ix, cls}) {
		const getText = (hpMetas, prop, fnFormat = String) => hpMetas[ix].faces ? fnFormat(hpMetas[ix][prop]) : "-";

		const cellDie = characterLevel === 1 || !faces
			? this._getCell({fnGetText: ({hpMetas}) => getText(hpMetas, "die")})
			: veT`<td><div class="ve-flex-v-center ve-flex-h-right">${this._getIptHp({id, hp, faces, characterLevel})}</div></td>`;

		return veT`<tr>
			<td>${characterLevel}: ${(cls?.name ?? ref.name).qq()} ${classLevel}</td>
			${cellDie}
			${this._getCell({fnGetText: ({hpMetas}) => getText(hpMetas, "con", UiUtil.intToBonus)})}
			${this._getCell({fnGetText: ({hpMetas}) => getText(hpMetas, "total")})}
		</tr>`;
	}

	_getRowTotal () {
		const getSum = (hpMetas, prop) => hpMetas.map(it => it[prop]).sum();

		return veT`<tr class="ve-bold">
			<td>Total</td>
			${this._getCell({fnGetText: ({hpMetas}) => `${getSum(hpMetas, "die")}`})}
			${this._getCell({fnGetText: ({hpMetas}) => UiUtil.intToBonus(getSum(hpMetas, "con"))})}
			${this._getCell({fnGetText: ({hpMetas}) => `${getSum(hpMetas, "total")}`})}
		</tr>`;
	}

	_getRowMaximum () {
		return veT`<tr title="Includes bonuses entered by hand">
			<td colspan="3">Hit Point Maximum</td>
			${this._getCell({fnGetText: ({hpMax}) => `${hpMax}`})}
		</tr>`;
	}

	_getIptHp ({id, hp, faces, characterLevel}) {
		const average = CharacterSheetLevels.getHpAverage(faces);
		const ipt = veT`<input class="ve-form-control ve-input-xs form-control--minimal ve-text-right ve-w-60p ve-ml-2" inputmode="numeric" placeholder="${average}" aria-label="Hit Points rolled for level ${characterLevel}">`
			.vee.val(hp ?? "")
			.vee.onn("change", () => {
				const raw = ipt.vee.val().trim();
				const num = raw ? UiUtil.strToInt(raw, 0, {min: 1, max: faces, fallbackOnNaN: average}) : null;
				ipt.vee.val(num ?? "");
				this._comp.assign(CharacterSheetLevels.getWithHp({state: this._comp.state, id, hp: num}));
			});
		return veT`<label class="ve-flex-v-center ve-mb-0" title="The rolled Hit Die, without Constitution. Leave empty to use the average."><div class="ve-muted">d${faces}</div>${ipt}</label>`;
	}

	async _pHandleClick_remove () {
		const comp = this._comp;
		const {characterLevel} = CharacterSheetLevels.getLevelMetas(comp.state).at(-1);
		if (!await InputUiUtil.pGetUserBoolean({
			title: "Remove Last Level",
			htmlDescription: `<div>This will remove level ${characterLevel}. Its choices return if you level up in the same class again.<br>Are you sure?</div>`,
			textYes: "Remove",
			textNo: "Cancel",
		})) return;
		comp.assign(CharacterSheetLevels.getRemovedLast({state: comp.state}));
	}
}
