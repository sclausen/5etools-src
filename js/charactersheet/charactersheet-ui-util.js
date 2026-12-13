import {PAGE__CLASS_FEATURE, PAGE__SUBCLASS_FEATURE} from "./charactersheet-consts.js";
import {CharacterSheetUtil} from "./charactersheet-util.js";

export class CharacterSheetUiUtil {
	static getField ({title, body, controls = null, clazz = "", clazzBody = ""}) {
		return veT`<div class="ve-charsheet__field ve-b-1p ve-flex-col ve-min-w-0 ${clazz}">
			<div class="ve-charsheet__field-header ve-split-v-center">
				<div>${title}</div>
				<div class="ve-flex-v-center">${controls}</div>
			</div>
			<div class="ve-min-h-0 ve-overflow-x-auto ${clazzBody}">${body}</div>
		</div>`;
	}

	static getRow ({name, value, title = null}) {
		return veT`<div class="ve-charsheet__row ve-split-v-center ve-bb-1p" ${title ? `title="${title.qq()}"` : ""}>
			<div class="ve-mr-2">${name}</div>
			<div class="ve-text-right">${value}</div>
		</div>`;
	}

	static getMuted (text) {
		return veT`<span class="ve-muted ve-italic">${`${text}`.qq()}</span>`;
	}

	static getBtnAdd ({title, fnClick, text = "Add"}) {
		return veT`<button class="ve-btn ve-btn-xxs ve-btn-default" title="${title.qq()}"><span class="glyphicon glyphicon-plus"></span> ${text}</button>`
			.vee.onn("click", fnClick);
	}

	static getBtnDelete ({title = "Delete", fnClick}) {
		return veT`<button class="ve-btn ve-btn-xxs ve-btn-danger" title="${title.qq()}" aria-label="${title.qq()}"><span class="glyphicon glyphicon-trash"></span></button>`
			.vee.onn("click", fnClick);
	}

	/* -------------------------------------------- */

	static getLink ({ref, ent}) {
		const name = CharacterSheetUtil.getRefDisplayName({ref, ent}).qq();
		if (!ent || !ref) return veT`<span class="ve-muted">${name}</span>`;

		const attributes = Renderer.hover.getHoverElementAttributes({page: ref.page, source: ref.source, hash: ref.hash});
		return veT`<a href="${`${ref.page}#${ref.hash}`.qq()}" ${attributes}>${name}</a>`;
	}

	static _getHrefClassFeature ({page, hash}) {
		const {className, classSource, subclassShortName, subclassSource, level} = UrlUtil.autoDecodeHash(hash, {page});
		const hashClass = UrlUtil.URL_TO_HASH_BUILDER[UrlUtil.PG_CLASSES]({name: className, source: classSource});
		const statePart = UrlUtil.getClassesPageStatePart({
			feature: {ixLevel: level - 1, ixFeature: 0},
			...page === PAGE__SUBCLASS_FEATURE ? {subclass: {shortName: subclassShortName, source: subclassSource}} : {},
		});
		return `${UrlUtil.PG_CLASSES}#${hashClass}${HASH_PART_SEP}${statePart}`;
	}

	static getLinkModifierSource ({name, ref}) {
		if (!ref) return veT`<span>${name.qq()}</span>`;

		const href = [PAGE__CLASS_FEATURE, PAGE__SUBCLASS_FEATURE].includes(ref.page)
			? this._getHrefClassFeature(ref)
			: `${ref.page}#${ref.hash}`;
		return veT`<a href="${href.qq()}" ${Renderer.hover.getHoverElementAttributes({page: ref.page, source: ref.source, hash: ref.hash})}>${name.qq()}</a>`;
	}

	static getDispModifierReason ({note, source = null}) {
		return veT`<div class="ve-min-w-0">${source ? this.getLinkModifierSource(source) : null}${source && note ? ", " : ""}${note.qq()}</div>`;
	}

	static getRollerD20 ({name, display = name}) {
		const ele = veT`<span></span>`;
		let bonusPrev = null;

		const update = bonus => {
			if (bonus === bonusPrev) return;
			bonusPrev = bonus;
			ele.vee.html(Renderer.get().render(`{@d20 ${bonus}|${display}|${name}}`));
		};

		return {ele, update};
	}

	static getDispRendered (entry) {
		return veT`<div class="ve-rd__b">${Renderer.get().setFirstSection(true).render(entry)}</div>`;
	}

	/* -------------------------------------------- */

	static getPips ({count, spent, title, fnSet}) {
		const wrp = veT`<div class="ve-flex-v-center"></div>`;
		[...new Array(Math.max(0, count))]
			.forEach((_, i) => {
				const isSpent = i < spent;
				veT`<button class="ve-ui-prof__btn-cycle ve-mr-1" data-state="${isSpent ? 1 : 0}" title="${title.qq()}" aria-label="${`${title} (${i + 1}/${count})`.qq()}" aria-pressed="${isSpent}"></button>`
					.vee.onn("click", () => fnSet(isSpent && i === spent - 1 ? i : i + 1))
					.vee.appendTo(wrp);
			});
		return wrp;
	}

	static getIptInt ({value: valueInitial, min = null, max = null, title, clazz = "", fnSet}) {
		let value = valueInitial;
		const ipt = veT`<input class="ve-form-control ve-input-xs form-control--minimal ve-text-center ${clazz}" inputmode="numeric" title="${title.qq()}" aria-label="${title.qq()}">`
			.vee.val(value)
			.vee.onn("keydown", evt => {
				if (evt.key === "Enter" || evt.key === "Escape") ipt.blur();
			})
			.vee.onn("change", () => {
				const raw = ipt.vee.val().trim();
				const isRelative = /^[+-]/.test(raw) && !(min == null || min < 0);
				const num = UiUtil.strToInt(raw, 0, {fallbackOnNaN: isRelative ? 0 : value});
				const nxt = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, isRelative ? value + num : num));
				ipt.vee.val(nxt);
				if (nxt === value) return;
				value = nxt;
				fnSet(nxt);
			});
		return ipt;
	}

	static getIptObjectStr ({comp, prop, key, title, isTextarea = false}) {
		const ipt = (isTextarea
			? veT`<textarea class="ve-form-control form-control--minimal ve-resize-none ve-w-100 ve-h-100" aria-label="${title.qq()}"></textarea>`
			: veT`<input class="ve-form-control ve-input-xs form-control--minimal" aria-label="${title.qq()}">`)
			.vee.val(comp.state[prop][key] || "");
		UiUtil.bindTypingEnd({ipt, fnKeyup: () => comp.state[prop] = {...comp.state[prop], [key]: ipt.vee.val()}});
		return ipt;
	}
}

export class CharacterSheetUiModuleBase {
	constructor ({ui}) {
		this._ui = ui;
		this._hashes = {};
	}

	get _comp () { return this._ui.comp; }

	render (parent) { throw new Error("Unimplemented!"); }

	update (ctx) { throw new Error("Unimplemented!"); }

	_doIfChanged ({ident, data, fn}) {
		const hash = JSON.stringify(data);
		if (this._hashes[ident] === hash) return;
		this._hashes[ident] = hash;
		fn();
	}
}
