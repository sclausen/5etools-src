import "../../../js/parser.js";
import "../../../js/utils.js";
import "../../../js/utils-ui.js";
import {CharacterSheetComponent} from "../../../js/charactersheet/charactersheet-component.js";
import {CharacterSheetPlay} from "../../../js/charactersheet/charactersheet-play.js";

const getState = (state = {}) => ({...CharacterSheetComponent.getDefaultState(), ...state});

const getDerived = ({hpMax = 9, level = 1, hitDiceFaces = 8, con = 0} = {}) => ({
	hpMax: {total: hpMax},
	hpCurrent: -999,
	level,
	hitDice: hitDiceFaces ? [{classHash: "cleric_xphb", name: "Cleric", faces: hitDiceFaces, total: level}] : [],
	abilities: {con: {mod: con}},
	resources: [],
});

const getResource = ({id, spent = 2, recharge}) => ({id, entity: {name: id, max: 3, spent, recharge}});

describe("CharacterSheetPlay amounts", () => {
	it.each([
		["5", 5],
		[" 5 ", 5],
		["2.7", 2],
		["", null],
		["0", null],
		["0.5", null],
		["-3", null],
		["abc", null],
	])("Reads %j as %j", (raw, expected) => {
		expect(CharacterSheetPlay.getAmount(raw)).toBe(expected);
	});
});

describe("CharacterSheetPlay hit points", () => {
	it("Takes damage from temporary hit points first", () => {
		expect(CharacterSheetPlay.getDamaged({state: getState({hpTemp: 3}), derived: getDerived(), amount: 5}))
			.toEqual({hpTemp: 0, hpCurrent: 7});
		expect(CharacterSheetPlay.getDamaged({state: getState({hpTemp: 8}), derived: getDerived(), amount: 5}))
			.toEqual({hpTemp: 3, hpCurrent: null});
	});

	it("Adds up damage taken before the sheet has updated", () => {
		const state = getState();
		const derived = getDerived();
		Object.assign(state, CharacterSheetPlay.getDamaged({state, derived, amount: 2}));
		Object.assign(state, CharacterSheetPlay.getDamaged({state, derived, amount: 2}));
		expect(state.hpCurrent).toBe(5);
	});

	it("Never drops below zero", () => {
		expect(CharacterSheetPlay.getDamaged({state: getState({hpCurrent: 4}), derived: getDerived(), amount: 50}))
			.toEqual({hpTemp: 0, hpCurrent: 0});
	});

	it("Uses the displayed value if the stored value exceeds the maximum", () => {
		expect(CharacterSheetPlay.getDamaged({state: getState({hpCurrent: 20}), derived: getDerived({hpMax: 9}), amount: 2}))
			.toEqual({hpTemp: 0, hpCurrent: 7});
	});

	it("Heals up to the maximum", () => {
		const state = getState({hpCurrent: 4});
		const derived = getDerived();
		expect(CharacterSheetPlay.getHealed({state, derived, amount: 3})).toEqual({hpCurrent: 7});
		expect(CharacterSheetPlay.getHealed({state, derived, amount: 5})).toEqual({hpCurrent: null});
		expect(CharacterSheetPlay.getHealed({state, derived, amount: 50})).toEqual({hpCurrent: null});
	});

	it("Clears death saves when healed from zero", () => {
		const state = getState({hpCurrent: 0, deathSavesSuccess: 1, deathSavesFailure: 2});
		expect(CharacterSheetPlay.getHealed({state, derived: getDerived(), amount: 1}))
			.toEqual({hpCurrent: 1, deathSavesSuccess: 0, deathSavesFailure: 0});
	});

	it("Clears death saves when hit points are raised from zero by hand", () => {
		const derived = getDerived();
		expect(CharacterSheetPlay.getWithHpCurrent({state: getState({hpCurrent: 0}), derived, value: 5})).toEqual({hpCurrent: 5, deathSavesSuccess: 0, deathSavesFailure: 0});
		expect(CharacterSheetPlay.getWithHpCurrent({state: getState({hpCurrent: 0}), derived, value: 0})).toEqual({hpCurrent: 0});
		expect(CharacterSheetPlay.getWithHpCurrent({state: getState({hpCurrent: 3}), derived, value: 9})).toEqual({hpCurrent: null});
	});

	it("Does not heal without a maximum", () => {
		expect(CharacterSheetPlay.getHealed({state: getState(), derived: getDerived({hpMax: 0}), amount: 5})).toEqual({hpCurrent: null});
	});

	it("Replaces temporary hit points only with a higher value", () => {
		expect(CharacterSheetPlay.getWithHpTemp({state: getState({hpTemp: 5}), amount: 3})).toEqual({hpTemp: 5});
		expect(CharacterSheetPlay.getWithHpTemp({state: getState({hpTemp: 5}), amount: 8})).toEqual({hpTemp: 8});
	});
});

describe("CharacterSheetPlay damage notes", () => {
	it.each([
		[8, 10],
		[22, 11],
		[100, 30],
	])("Asks for a concentration save after %i damage", (amount, dc) => {
		const notes = CharacterSheetPlay.getDamageNotes({
			state: getState({concentration: "Bless"}),
			derived: getDerived({hpMax: 200}),
			amount,
		});
		expect(notes).toEqual([`Concentrating on Bless: DC ${dc} Constitution saving throw.`]);
	});

	it("Has no notes without concentration", () => {
		expect(CharacterSheetPlay.getDamageNotes({state: getState({concentration: " "}), derived: getDerived(), amount: 3})).toEqual([]);
	});

	it("Notes that concentration ends at zero", () => {
		expect(CharacterSheetPlay.getDamageNotes({state: getState({concentration: "Bless"}), derived: getDerived(), amount: 9}))
			.toEqual(["Concentration on Bless ends at 0 Hit Points."]);
	});

	it("Notes the failed death save when damaged at zero", () => {
		expect(CharacterSheetPlay.getDamageNotes({state: getState({hpCurrent: 0}), derived: getDerived(), amount: 3}))
			.toEqual(["Damage at 0 Hit Points counts as a failed Death Save, or two on a Critical Hit."]);
	});

	it("Has no failed death save if temporary hit points absorb the damage", () => {
		expect(CharacterSheetPlay.getDamageNotes({state: getState({hpCurrent: 0, hpTemp: 5}), derived: getDerived(), amount: 3}))
			.toEqual([]);
	});
});

describe("CharacterSheetPlay hit dice", () => {
	const classHash = "cleric_xphb";

	it.each([
		[2, "1d8 + 2"],
		[0, "1d8"],
		[-1, "1d8 - 1"],
	])("Builds the formula for a modifier of %i", (con, expected) => {
		expect(CharacterSheetPlay.getHitDieFormula({derived: getDerived({con}), classHash})).toBe(expected);
	});

	it("Has no formula without a class", () => {
		expect(CharacterSheetPlay.getHitDieFormula({derived: getDerived({hitDiceFaces: null}), classHash})).toBe(null);
	});

	it.each([
		["a wounded character", {hpCurrent: 3}, {}, true],
		["a character at full hit points", {}, {}, false],
		["no remaining hit dice", {hpCurrent: 3, hitDiceSpent: {cleric_xphb: 1}}, {}, false],
		["no class", {hpCurrent: 3}, {hitDiceFaces: null}, false],
	])("Checks if %s can spend a hit die", (_, state, derived, expected) => {
		expect(CharacterSheetPlay.isCanSpendHitDie({state: getState(state), derived: getDerived(derived), classHash})).toBe(expected);
	});

	it.each([
		[2, 2, false],
		[2, 3, true],
		[2, 10, true],
		[-3, -2, true],
		[-3, -3, false],
	])("Checks totals for a modifier of %i: %i", (con, total, expected) => {
		expect(CharacterSheetPlay.isValidHitDieTotal({derived: getDerived({con}), total})).toBe(expected);
	});

	it("Counts the dice of each class separately", () => {
		const state = getState({hpCurrent: 3, hitDiceSpent: {wizard_xphb: 1}});
		const derived = getDerived();
		expect(CharacterSheetPlay.getHitDieSpent({state, derived, total: 4, classHash}).hitDiceSpent).toEqual({wizard_xphb: 1, cleric_xphb: 1});
		expect(CharacterSheetPlay.isCanSpendHitDie({state, derived, classHash})).toBe(true);
		expect(CharacterSheetPlay.isCanSpendHitDie({state, derived, classHash: "wizard_xphb"})).toBe(false);
	});

	it("Heals at least one hit point", () => {
		const state = getState({hpCurrent: 3});
		const derived = getDerived();
		expect(CharacterSheetPlay.getHitDieSpent({state, derived, total: -1, classHash})).toEqual({hpCurrent: 4, hitDiceSpent: {cleric_xphb: 1}});
		expect(CharacterSheetPlay.getHitDieSpent({state, derived, total: 4, classHash})).toEqual({hpCurrent: 7, hitDiceSpent: {cleric_xphb: 1}});
	});
});

describe("CharacterSheetPlay recharge", () => {
	it.each([
		[{rechargeShort: "all", isRechargeLong: true}, "Short Rest"],
		[{rechargeShort: 1, isRechargeLong: true}, "Long Rest, 1 per Short Rest"],
		[{rechargeShort: null, isRechargeLong: true}, "Long Rest"],
		[{rechargeShort: null, isRechargeLong: false}, null],
	])("Displays %j as %p", (meta, expected) => {
		expect(CharacterSheetPlay.getRechargeDisplay(meta)).toBe(expected);
	});
});

describe("CharacterSheetPlay rests", () => {
	const resources = [
		getResource({id: "short", recharge: "restShort"}),
		getResource({id: "long", recharge: "restLong"}),
		getResource({id: "none", recharge: "none"}),
	];
	const grants = {
		spells: [
			{sourceKey: "species", uid: "a|xphb", freeCasts: {count: 1, recharge: "restShort"}},
			{sourceKey: "species", uid: "b|xphb", freeCasts: {count: 1, recharge: "restLong"}},
			{sourceKey: "species", uid: "c|xphb", freeCasts: null},
		],
	};

	it("Recharges class resources", () => {
		const derived = {...getDerived(),
			resources: [
				{key: "a", rechargeShort: "all"},
				{key: "b", rechargeShort: 1},
				{key: "c", rechargeShort: 1},
				{key: "d", rechargeShort: null},
			]};
		const state = getState({classResourcesSpent: {a: 3, b: 3, c: 1, d: 2}});
		expect(CharacterSheetPlay.getShortRest({state, grants, derived}).classResourcesSpent).toEqual({b: 2, d: 2});
		expect(CharacterSheetPlay.getLongRest({state}).classResourcesSpent).toEqual({});
	});

	it("Recharges short rest features on a short rest", () => {
		const state = getState({
			resources,
			pactSlotsSpent: 1,
			slotsSpent: {1: 2},
			freeCastsSpent: {"species:a|xphb": 1, "species:b|xphb": 1},
		});
		const out = CharacterSheetPlay.getShortRest({state, grants, derived: getDerived()});
		expect(Object.keys(out).sort()).toEqual(["classResourcesSpent", "freeCastsSpent", "pactSlotsSpent", "resources"]);
		expect(out.resources.map(it => it.entity.spent)).toEqual([0, 2, 2]);
		expect(out.pactSlotsSpent).toBe(0);
		expect(out.freeCastsSpent).toEqual({"species:b|xphb": 1});
	});

	it("Recharges everything but the resources without recharge on a long rest", () => {
		const state = getState({
			resources,
			hpCurrent: 1,
			hpTemp: 4,
			hitDiceSpent: {cleric_xphb: 1},
			pactSlotsSpent: 1,
			slotsSpent: {1: 2},
			freeCastsSpent: {"species:b|xphb": 1},
			deathSavesSuccess: 1,
			deathSavesFailure: 2,
			exhaustion: 2,
		});
		expect(CharacterSheetPlay.getLongRest({state})).toEqual({
			hpCurrent: null,
			hpTemp: 0,
			hitDiceSpent: {},
			pactSlotsSpent: 0,
			slotsSpent: {},
			freeCastsSpent: {},
			classResourcesSpent: {},
			deathSavesSuccess: 0,
			deathSavesFailure: 0,
			exhaustion: 1,
			resources: [
				getResource({id: "short", spent: 0, recharge: "restShort"}),
				getResource({id: "long", spent: 0, recharge: "restLong"}),
				getResource({id: "none", spent: 2, recharge: "none"}),
			],
		});
	});

	it("Keeps exhaustion at zero or above", () => {
		expect(CharacterSheetPlay.getLongRest({state: getState()}).exhaustion).toBe(0);
	});

	it("Does not mutate the state", () => {
		const state = getState({resources});
		const before = MiscUtil.copyFast(state);
		CharacterSheetPlay.getShortRest({state, grants, derived: getDerived()});
		CharacterSheetPlay.getLongRest({state});
		expect(state).toEqual(before);
	});
});
