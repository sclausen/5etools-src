import {CharacterSheetDataManager} from "./charactersheet/charactersheet-datamanager.js";
import {CharacterSheetManager} from "./charactersheet/charactersheet-manager.js";
import {CharacterSheetUi} from "./charactersheet/charactersheet-ui.js";

class CharacterSheetPage {
	static _STORAGE_KEY_STATE = "state";

	constructor () {
		this._dataManager = null;
		this._manager = null;
		this._ui = null;
	}

	async pInit () {
		await Promise.all([
			PrereleaseUtil.pInit(),
			BrewUtil2.pInit(),
		]);
		await ExcludeUtil.pInitialise();

		this._dataManager = new CharacterSheetDataManager();
		this._manager = new CharacterSheetManager({
			storage: {
				pGet: () => StorageUtil.pGetForPage(CharacterSheetPage._STORAGE_KEY_STATE),
				pSet: data => StorageUtil.pSetForPage(CharacterSheetPage._STORAGE_KEY_STATE, data),
			},
		});

		await Promise.all([
			this._dataManager.pInit(),
			this._manager.pInit(),
		]);
		window.addEventListener("pagehide", () => this._manager.pFlush());

		this._ui = new CharacterSheetUi({manager: this._manager, dataManager: this._dataManager});
		await this._ui.pInit();
		this._ui.render(veEs(`#charactersheet-main`));

		window.dispatchEvent(new Event("toolsLoaded"));
	}
}

const characterSheetPage = new CharacterSheetPage();
window.addEventListener("load", () => void characterSheetPage.pInit());
globalThis.dbg_characterSheetPage = characterSheetPage;
