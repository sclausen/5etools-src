import {pLoadTestData} from "./charactersheet-test-util.js";
import {CharacterSheetComponent} from "../../../js/charactersheet/charactersheet-component.js";
import {CharacterSheetDataManager} from "../../../js/charactersheet/charactersheet-datamanager.js";

beforeAll(async () => pLoadTestData());

describe("CharacterSheetDataManager", () => {
	const getState = (...names) => {
		const comp = new CharacterSheetComponent();
		comp.state.levels = names.map((name, i) => ({id: `${i}`, entity: {ref: {page: "classes.html", source: "XPHB", hash: `${name.toLowerCase()}_xphb`, name}}}));
		return comp.state;
	};

	it("Finds the multiclass spell slot table, if there are several classes", async () => {
		const dataManager = new CharacterSheetDataManager();
		const {tableSlots, classes} = await dataManager.pGetResolved(getState("Cleric", "Wizard"));
		expect(Object.values(classes).map(it => it.name)).toEqual(["Cleric", "Wizard"]);
		expect(tableSlots.rows).toHaveLength(20);
		expect((await dataManager.pGetResolved(getState("Cleric"))).tableSlots).toBe(null);
	});

	it.each([
		["feats.html", "Alert", "alert_phb"],
		["items.html", "club", "club_dmg"],
		["spells.html", "Longstrider|XPHB", "longstrider_xphb"],
		["optionalfeatures.html", "devil's sight|xphb", "devil's%20sight_xphb"],
	])("Builds references on %s from %s", (page, uid, hash) => {
		expect(new CharacterSheetDataManager().getRefByUid(page, uid).hash.replace("%27", "'")).toBe(hash);
	});
});
