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
		const {state, grants, derived} = ctx;
		this._doIfChanged({
			ident: "features",
			data: [
				derived.effects,
				grants.classes.map(it => [it.hash, it.level, it.subclassName]),
				state.refSpecies,
				state.refBackground,
				state.customFeatures,
				grants.feats.map(it => [it.uid, it.origin, it.idManual]),
				grants.optionalfeatures,
				grants.featureOptions.map(it => [it.name, it.level]),
			],
			fn: () => this._update_features(ctx),
		});
	}

	_update_features (ctx) {
		this._dispFeatures.vee.empty();

		this._doAddGroup({
			title: "Applied Automatically",
			eles: ctx.derived.effects.map(effect => this._getRowEffect(effect)),
		});

		const {state, resolved, grants} = ctx;

		grants.classes
			.forEach(meta => {
				const {ent, subclassName, level} = meta;
				this._doAddGroup({
					title: `${ent?.name.qq()} ${level}`,
					eles: this.constructor.getFeatures({meta: {...meta, subclass: null}, featureOptions: grants.featureOptions})
						.map(feature => CharacterSheetUiUtil.getDispRendered(feature)),
				});
				this._doAddGroup({
					title: subclassName?.qq(),
					eles: this.constructor.getFeatures({meta: {...meta, ent: null}, featureOptions: grants.featureOptions})
						.map(feature => CharacterSheetUiUtil.getDispRendered(feature)),
				});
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

	_getRowEffect ({id, source, isDisabled}) {
		const cb = veT`<input type="checkbox" class="ve-mr-2" aria-label="${`Apply ${source.name}`.qq()}">`
			.vee.onn("change", () => this._comp.setObjectValue("effectsDisabled", id, cb.checked ? null : true));
		cb.checked = !isDisabled;
		return veT`<label class="ve-charsheet__row ve-flex-v-center ve-bb-1p ve-mb-0 ${isDisabled ? "ve-muted" : ""}" title="Applied automatically. Untick if it does not apply.">
			${cb}${CharacterSheetUiUtil.getLinkModifierSource(source)}
		</label>`;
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

	static _isExpertiseManual ({feature, dataManager}) {
		if (!/\bExpertise\b/.test(JSON.stringify(feature))) return false;

		let isManual = true;
		MiscUtil.getWalker({isNoModification: true})
			.walk(feature, {
				object: obj => {
					if (CharacterSheetUtil.isFeature(obj) && dataManager.getFoundryData(CharacterSheetUtil.getFeatureKey(obj))?.entryData?.expertise) isManual = false;
				},
			});
		return isManual;
	}

	static getDispExpertise ({features, dataManager}) {
		if (!features.some(feature => this._isExpertiseManual({feature, dataManager}))) return null;
		return CharacterSheetUiUtil.getMuted("Set Expertise on the sheet by clicking the proficiency marker of a skill until it shows a star.");
	}

	static getFeatures ({meta: {ent: cls, subclass, level}, levelMin = 1, featureOptions = []}) {
		return [
			...this._getFeatures_ent({ent: cls, featuresByLevel: cls?.classFeatures, level, levelMin, featureOptions}),
			...this._getFeatures_ent({ent: subclass, featuresByLevel: subclass?.subclassFeatures, level, levelMin, featureOptions}),
		];
	}

	static _getFeatures_ent ({ent, featuresByLevel, level, levelMin, featureOptions}) {
		if (!ent) return [];

		return (featuresByLevel || [])
			.flatMap((features, ix) => features.map(feature => ({feature, levelFeature: feature.level ?? ix + 1})))
			.filter(({levelFeature}) => levelFeature >= levelMin && levelFeature <= level)
			.filter(({feature}) => !feature.gainSubclassFeature && !CharacterSheetUtil.isAbilityScoreImprovement(feature))
			.map(({feature, levelFeature}) => {
				const cpy = MiscUtil.copyFast(feature);
				const selected = featureOptions
					.filter(it => it.ent === ent && it.level === levelFeature && it.featureName === feature.name)
					.map(it => it.name);

				MiscUtil.getWalker({isAllowDeleteObjects: true})
					.walk(cpy.entries || [], {
						object: obj => {
							if (obj.type !== "options") return obj;
							if (CharacterSheetUtil.isOptionalfeatureOptions({cls: ent, options: obj})) return undefined;
							if (selected.length && obj.count != null) obj.entries = obj.entries.filter(it => !it.name || selected.includes(it.name));
							return obj;
						},
					});

				cpy.entries = (cpy.entries || []).filter(Boolean);
				return cpy;
			})
			.filter(it => it.entries.length);
	}
}
