import {CharacterSheetComponent} from "./charactersheet-component.js";
import {SCHEMA_VERSION} from "./charactersheet-consts.js";
import {CharacterSheetImportValidator} from "./charactersheet-importvalidator.js";

export class CharacterSheetManager {
	constructor ({storage}) {
		this._storage = storage;

		this._activeId = null;
		this._activeComponent = null;
		this._characters = {};

		this._idsDirty = new Set();
		this._idsDeleted = new Set();
		this._isActiveIdDirty = false;
		this._pFlushing = Promise.resolve();

		this._hooksActive = [];

		this._saveThrottled = MiscUtil.throttle(this.pFlush.bind(this), 100);
	}

	get activeId () { return this._activeId; }
	get activeComponent () { return this._activeComponent; }

	addHookActive (hook) { this._hooksActive.push(hook); }

	async pInit () {
		const saved = await this._storage.pGet();
		this._characters = saved?.characters || {};

		const ids = Object.keys(this._characters);
		this._doSetActive(ids.includes(saved?.activeId) ? saved.activeId : ids[0] ?? null);
	}

	getCharacterMetas () {
		this._doSyncActive();
		return Object.entries(this._characters)
			.map(([id, {state}]) => ({id, name: state.name}));
	}

	/* -------------------------------------------- */

	_doSyncActive () {
		if (this._activeId == null) return;
		this._characters[this._activeId] = this._activeComponent.getSaveableState();
	}

	_doSetActive (id) {
		this._activeId = id;
		this._activeComponent = null;

		if (id != null) {
			this._activeComponent = new CharacterSheetComponent();
			this._activeComponent.setStateFrom(this._characters[id], true);
			this._activeComponent.addHookAllBase(() => {
				this._idsDirty.add(id);
				this._saveThrottled();
			});
		}

		this._hooksActive.forEach(hook => hook());
	}

	async pFlush () {
		this._pFlushing = this._pFlushing
			.catch(() => null)
			.then(() => this._pDoFlush());
		return this._pFlushing;
	}

	async _pDoFlush () {
		if (!this._idsDirty.size && !this._idsDeleted.size && !this._isActiveIdDirty) return;

		this._doSyncActive();

		const idsDirty = [...this._idsDirty];
		const idsDeleted = [...this._idsDeleted];
		const dirty = idsDirty.mergeMap(id => ({[id]: this._characters[id]}));

		this._idsDirty.clear();
		this._idsDeleted.clear();
		this._isActiveIdDirty = false;

		try {
			const saved = await this._storage.pGet();
			const characters = {...saved?.characters, ...dirty};
			idsDeleted.forEach(id => delete characters[id]);
			await this._storage.pSet({activeId: this._activeId, characters});
			this._doAdoptSaved(characters);
		} catch (e) {
			idsDirty.forEach(id => this._idsDirty.add(id));
			idsDeleted.forEach(id => this._idsDeleted.add(id));
			throw e;
		}
	}

	_doAdoptSaved (characters) {
		const idsLocal = [...this._idsDirty, this._activeId].filter(id => id != null);
		const local = idsLocal.mergeMap(id => ({[id]: this._characters[id]}));
		this._characters = {...characters, ...local};
		this._idsDeleted.forEach(id => delete this._characters[id]);
	}

	async pSetActive (id) {
		this._doSyncActive();
		this._doSetActive(id);
		this._isActiveIdDirty = true;
		await this.pFlush();
	}

	async _pAdd (saveable) {
		const id = CryptUtil.uid();
		this._doSyncActive();
		this._characters[id] = saveable;
		this._idsDirty.add(id);
		this._doSetActive(id);
		await this.pFlush();
		return id;
	}

	async pCreate () {
		return this._pAdd(new CharacterSheetComponent().getSaveableState());
	}

	async pDuplicate (id) {
		this._doSyncActive();
		const saveable = MiscUtil.copyFast(this._characters[id]);
		saveable.state.name = `${saveable.state.name} (Copy)`.trim();
		return this._pAdd(saveable);
	}

	async pDelete (id) {
		this._doSyncActive();
		delete this._characters[id];
		this._idsDirty.delete(id);
		this._idsDeleted.add(id);
		if (this._activeId === id) this._doSetActive(Object.keys(this._characters)[0] ?? null);
		await this.pFlush();
	}

	/* -------------------------------------------- */

	getExport (id) {
		this._doSyncActive();
		return {
			schemaVersion: SCHEMA_VERSION,
			character: MiscUtil.copyFast(this._characters[id]),
		};
	}

	async pImport (json) {
		if (json?.character?.state && json.schemaVersion > SCHEMA_VERSION) throw new Error("This character was created with a newer version!");
		if (!CharacterSheetImportValidator.isValid(json)) throw new Error("Not a valid character sheet file!");

		const comp = new CharacterSheetComponent();
		comp.setStateFrom(json.character, true);
		return this._pAdd(comp.getSaveableState());
	}
}
