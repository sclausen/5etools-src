export class CharacterSheetUiFocus {
	static _SELECTOR_FOCUSABLE = "button, input, select, textarea, a[href]";

	static _getFocusable (wrp) {
		return [...wrp.querySelectorAll(this._SELECTOR_FOCUSABLE)]
			.filter(ele => !ele.disabled && ele.getClientRects().length);
	}

	static _getKey (ele) {
		return [ele.tagName, ele.getAttribute("aria-label") || ele.title || ele.textContent.trim()].join(":");
	}

	static _getAncestorMetas (ele) {
		const key = this._getKey(ele);
		const metas = [];
		for (let wrp = ele.parentElement; wrp; wrp = wrp.parentElement) {
			const focusable = this._getFocusable(wrp);
			const sameKey = focusable.filter(it => this._getKey(it) === key);
			metas.push({
				wrp,
				ix: focusable.indexOf(ele),
				ixSameKey: sameKey.indexOf(ele),
				cntSameKey: sameKey.length,
			});
		}
		return {key, metas};
	}

	static _getReplacement ({key, metas}) {
		const {wrp, ix, ixSameKey, cntSameKey} = metas.find(it => it.wrp.isConnected);
		const focusable = this._getFocusable(wrp);
		const sameKey = focusable.filter(it => this._getKey(it) === key);
		if (sameKey.length >= cntSameKey) return sameKey[ixSameKey];

		const isSafe = it => !it.classList.contains("ve-btn-danger");
		return focusable.slice(0, ix + 1).findLast(isSafe) || focusable.slice(ix + 1).find(isSafe);
	}

	static doKeepFocus (fn) {
		const ele = document.activeElement;
		if (!ele?.matches(this._SELECTOR_FOCUSABLE)) return fn();

		const ancestorMeta = this._getAncestorMetas(ele);
		const {selectionStart, selectionEnd} = ele;

		fn();

		if (ele.isConnected) return;

		const eleNxt = this._getReplacement(ancestorMeta);
		if (!eleNxt) return;
		eleNxt.focus({preventScroll: true});
		if (selectionStart != null && eleNxt.selectionStart != null) eleNxt.setSelectionRange(selectionStart, selectionEnd);
	}
}
