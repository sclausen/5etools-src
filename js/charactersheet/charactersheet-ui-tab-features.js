import {CharacterSheetUtil} from "./charactersheet-util.js";
import {CharacterSheetUiModuleBase, CharacterSheetUiUtil} from "./charactersheet-ui-util.js";

export class CharacterSheetUiTabFeatures extends CharacterSheetUiModuleBase {
	static NAME = "Features";

	render (parent) {
		this._dispFeatures = veT`<div></div>`;

		const btnAddFeat = CharacterSheetUiUtil.getBtnAdd({title: "Add Feat", text: "Feat", fnClick: () => this._pHandleClick_addFeat()})
			.vee.addClass("ve-mr-1");
		const btnAddCustom = CharacterSheetUiUtil.getBtnAdd({title: "Add Custom Feature", text: "Custom", fnClick: () => this._pHandleClick_addCustom()});

		CharacterSheetUiUtil.getField({
			title: "Class Features, Species Traits, Feats",
			body: this._dispFeatures,
			clazz: "ve-h-100",
			clazzBody: "ve-h-100 ve-overflow-y-auto",
			controls: veT`<div class="ve-flex-v-center">${btnAddFeat}${btnAddCustom}</div>`,
		})
			.vee.appendTo(parent);
	}

	async _pHandleClick_addFeat () {
		(await this._ui.pickers.pGetUserFeats())
			.forEach(ref => this._comp.addCollectionItem("feats", {ref}));
	}

	async _pHandleClick_addCustom () {
		const name = await InputUiUtil.pGetUserString({title: "Feature Name"});
		if (!name?.trim()) return;
		const text = await InputUiUtil.pGetUserText({title: `Description of ${name.trim()}`});
		if (text == null) return;
		this._comp.addCollectionItem("customFeatures", {name: name.trim(), text});
	}

	/* -------------------------------------------- */

	update (ctx) {
		const {state, grants} = ctx;
		this._doIfChanged({
			ident: "features",
			data: [
				state.levels,
				state.refSpecies,
				state.refBackground,
				state.customFeatures,
				grants.feats.map(it => [it.uid, it.origin, it.idManual]),
				grants.optionalfeatures,
				grants.featureOptions.map(it => [it.name, it.featureName]),
			],
			fn: () => this._update_features(ctx),
		});
	}

	_update_features (ctx) {
		this._dispFeatures.vee.empty();

		const {state, resolved, grants} = ctx;

		this._doAddGroup({
			title: resolved.cls?.name,
			eles: this.constructor.getClassFeatures({cls: resolved.cls, level: state.levels.length, featureOptions: grants.featureOptions})
				.map(feature => CharacterSheetUiUtil.getDispRendered(feature)),
		});

		this._doAddGroup({
			title: "Options",
			eles: grants.optionalfeatures
				.map(({uid}) => this._getDispEntity({ent: ctx.optionalfeatures[uid], uid})),
		});

		this._doAddGroup({
			title: resolved.species?.name,
			eles: resolved.species
				? [CharacterSheetUiUtil.getDispRendered({type: "entries", entries: resolved.species.entries || []})]
				: [],
		});

		this._doAddGroup({
			title: "Feats",
			eles: grants.feats
				.map(({uid, ent, idManual}) => this._getDispEntity({
					ent,
					uid,
					fnDelete: idManual ? () => this._comp.removeCollectionItem("feats", idManual) : null,
				})),
		});

		this._doAddGroup({
			title: "Custom",
			eles: state.customFeatures
				.map(({id, entity: {name, text}}) => this._getDispDeletable({
					ele: veT`<div><b class="ve-italic">${name.qq()}.</b> <span class="ve-rd__pre-wrap">${text.qq()}</span></div>`,
					title: `Delete ${name}`,
					fnDelete: () => this._comp.removeCollectionItem("customFeatures", id),
				})),
		});

		if (!this._dispFeatures.childNodes.length) CharacterSheetUiUtil.getMuted("None").vee.appendTo(this._dispFeatures);
	}

	_doAddGroup ({title, eles}) {
		if (!eles.length) return;
		veT`<div class="ve-mb-3">
			<div class="ve-charsheet__group-header">${title}</div>
			${eles}
		</div>`
			.vee.appendTo(this._dispFeatures);
	}

	_getDispDeletable ({ele, title, fnDelete}) {
		if (!fnDelete) return ele;
		return veT`<div class="ve-flex ve-mb-1"><div class="ve-grow ve-min-w-0">${ele}</div><div class="ve-no-shrink ve-ml-2">${CharacterSheetUiUtil.getBtnDelete({title, fnClick: fnDelete})}</div></div>`;
	}

	_getDispEntity ({ent, uid, fnDelete = null}) {
		return this._getDispDeletable({
			ele: ent
				? CharacterSheetUiUtil.getDispRendered({type: "entries", name: ent.name, entries: ent.entries || []})
				: CharacterSheetUiUtil.getMuted(CharacterSheetUtil.getRefDisplayName({ref: {name: uid.split("|")[0].toTitleCase()}, ent: null})),
			title: "Delete Feat",
			fnDelete,
		});
	}

	/* -------------------------------------------- */

	static getClassFeatures ({cls, level, featureOptions = []}) {
		if (!cls) return [];

		return (cls.classFeatures || [])
			.slice(0, level)
			.flat()
			.map(feature => {
				const cpy = MiscUtil.copyFast(feature);
				const selected = featureOptions.filter(it => it.featureName === feature.name).map(it => it.name);

				MiscUtil.getWalker({isAllowDeleteObjects: true})
					.walk(cpy.entries || [], {
						object: obj => {
							if (obj.type !== "options") return obj;
							if (CharacterSheetUtil.isOptionalfeatureOptions({cls, options: obj})) return undefined;
							if (selected.length) obj.entries = obj.entries.filter(it => !it.name || selected.includes(it.name));
							return obj;
						},
					});

				cpy.entries = (cpy.entries || []).filter(Boolean);
				return cpy;
			})
			.filter(it => it.entries.length);
	}
}
