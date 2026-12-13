import {CharacterSheetLevels} from "./charactersheet-levels.js";
import {CharacterSheetUiModuleBase, CharacterSheetUiUtil} from "./charactersheet-ui-util.js";

export class CharacterSheetBuilderLevels extends CharacterSheetUiModuleBase {
	render (parent) {
		this._wrp = veT`<div></div>`.vee.appendTo(parent);
	}

	update ({state, resolved, derived}) {
		this._doIfChanged({
			ident: "levels",
			data: state.levels.map(({id, entity}) => [id, entity.ref]),
			fn: () => {
				this._wrp.vee.empty();
				this._dispTotal = null;
				this._dispMaximum = null;
				if (state.levels.length <= 1) return;

				const btnRemove = veT`<button class="ve-btn ve-btn-xxs ve-btn-danger" title="Remove Last Level">Remove Last Level</button>`
					.vee.onn("click", () => this._pHandleClick_remove());

				this._dispTotal = veT`<span class="ve-bold"></span>`;
				this._dispMaximum = veT`<span></span>`;

				CharacterSheetUiUtil.getField({
					title: "Levels",
					clazz: "ve-mb-3 ve-no-shrink",
					controls: btnRemove,
					body: veT`<div>${CharacterSheetLevels.getLevelMetas(state).map(levelMeta => this._getRow({levelMeta, cls: resolved.classes[levelMeta.hash]}))}
						${CharacterSheetUiUtil.getRow({name: "<b>Total</b>", value: this._dispTotal, title: "The sum of all Hit Dice, without Constitution"})}
						${CharacterSheetUiUtil.getRow({name: "Hit Point Maximum", value: this._dispMaximum, title: "Includes Constitution and other bonuses"})}
					</div>`,
				})
					.vee.appendTo(this._wrp);
			},
		});

		this._dispTotal?.vee.txt(`${CharacterSheetLevels.getHpDiceTotal({state, classes: resolved.classes})}`);
		this._dispMaximum?.vee.txt(`${derived.hpMax.total}`);
	}

	_getRow ({levelMeta: {id, ref, hp, characterLevel, classLevel}, cls}) {
		return CharacterSheetUiUtil.getRow({
			name: `Level ${characterLevel}: ${(cls?.name ?? ref.name).qq()} ${classLevel}`,
			value: characterLevel === 1 || !cls?.hd?.faces
				? `<span class="ve-muted">${cls?.hd?.faces ? `${cls.hd.faces} Hit Points` : ""}</span>`
				: this._getIptHp({id, hp, faces: cls.hd.faces, characterLevel}),
		});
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
