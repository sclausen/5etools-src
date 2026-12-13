import "../../../js/parser.js";
import "../../../js/utils.js";
import {CharacterSheetUtil} from "../../../js/charactersheet/charactersheet-util.js";

describe("CharacterSheetUtil", () => {
	it("Builds a reference from an entity", () => {
		expect(CharacterSheetUtil.getRef({page: UrlUtil.PG_CLASSES, ent: {name: "Cleric", source: "XPHB"}}))
			.toEqual({page: "classes.html", source: "XPHB", hash: "cleric_xphb", name: "Cleric"});
	});

	it("Keeps the stored name if the entity is missing", () => {
		const ref = {page: "items.html", source: "MyBrew", hash: "x_mybrew", name: "Odd Blade"};
		expect(CharacterSheetUtil.getRefDisplayName({ref, ent: null})).toBe("Odd Blade (not found)");
		expect(CharacterSheetUtil.getRefDisplayName({ref, ent: {name: "Odd Blade"}})).toBe("Odd Blade");
	});

	it.each([
		["ac", {group: "ac", key: null}],
		["save:str", {group: "save", key: "str"}],
		["skill:sleight of hand", {group: "skill", key: "sleight of hand"}],
		["spellDc:feat:magic initiate; cleric|xphb", {group: "spellDc", key: "feat:magic initiate; cleric|xphb"}],
	])("Round-trips target %s", (target, unpacked) => {
		expect(CharacterSheetUtil.unpackTarget(target)).toEqual(unpacked);
		expect(CharacterSheetUtil.getTarget(unpacked)).toBe(target);
	});

	it.each([
		["ac", "Armor Class"],
		["hpMax", "Hit Point Maximum"],
		["ability:str", "Strength Score"],
		["save:dex", "Dexterity Saving Throw"],
		["save", "All Saving Throws"],
		["skill:sleight of hand", "Sleight of Hand"],
		["weaponAttack:mace", "Mace Attack"],
		["weaponDamage:missing", "Weapon Damage"],
		["spellDc:class", "Cleric Spell Save DC"],
		["spellAttack:missing", "Spell Attack"],
		["foo", "foo"],
		["ability", "ability"],
	])("Displays target %s as %s", (target, expected) => {
		const state = {inventory: [{id: "mace", entity: {name: "Mace"}}]};
		const derived = {spellcasting: [{sourceKey: "class", name: "Cleric"}]};
		expect(CharacterSheetUtil.getTargetDisplay({target, state, derived})).toBe(expected);
	});

	it("Applies class spells only for the class they were chosen for", () => {
		const getState = hash => ({levels: hash ? [{id: "a", entity: {ref: {hash}}}] : []});
		const entity = {sourceKey: "class", classHash: "cleric_xphb"};
		expect(CharacterSheetUtil.isSpellAvailable({entity, state: getState("cleric_xphb")})).toBe(true);
		expect(CharacterSheetUtil.isSpellAvailable({entity, state: getState("fighter_xphb")})).toBe(false);
		expect(CharacterSheetUtil.isSpellAvailable({entity, state: getState(null)})).toBe(false);
		expect(CharacterSheetUtil.isSpellAvailable({entity: {sourceKey: "custom"}, state: getState("fighter_xphb")})).toBe(true);
	});
});
