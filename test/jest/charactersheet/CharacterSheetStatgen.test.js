import "./charactersheet-test-util.js";
import {CharacterSheetStatgen} from "../../../js/charactersheet/charactersheet-statgen.js";

const background = {ability: [
	{choose: {weighted: {from: ["int", "wis", "cha"], weights: [2, 1]}}},
	{choose: {weighted: {from: ["int", "wis", "cha"], weights: [1, 1, 1]}}},
]};

const getSaved = (mode, state) => ({mode, state: {common_ixAbilityScoreSetBackground: 0, common_backgroundChoiceMetasWeighted: [{}, {}], ...state}});

describe("Ability scores", () => {
	it("Uses a default for scores which are not yet assigned", () => {
		const totals = {str: 15, dex: 0, con: 1, int: 10, wis: 17, cha: 13};
		const saved = getSaved("array", {array_str_abilSelectedScoreIx: 0, array_int_abilSelectedScoreIx: 4, array_wis_abilSelectedScoreIx: 0, array_cha_abilSelectedScoreIx: 3});
		expect(CharacterSheetStatgen.getAbilityScores({saved, totals})).toEqual({str: 15, dex: 10, con: 11, int: 10, wis: 17, cha: 13});
	});

	it("Uses all scores in point buy mode", () => {
		const totals = {str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8};
		expect(CharacterSheetStatgen.getAbilityScores({saved: getSaved("pointbuy", {}), totals})).toEqual(totals);
	});
});

describe("Background increases", () => {
	const picks = {
		common_ixAbilityScoreSetBackground: 0,
		common_backgroundChoiceMetasWeighted: [{ability: "wis", amount: 2, ix: 0}, {ability: "cha", amount: 1, ix: 1}],
		common_backgroundChoiceMetasFrom: [],
	};

	it("Extracts the increases", () => {
		expect(CharacterSheetStatgen.getPicks({...picks, common_pulseAsi: true})).toEqual(picks);
		expect(CharacterSheetStatgen.getPicks({})).toEqual({common_ixAbilityScoreSetBackground: 0, common_backgroundChoiceMetasWeighted: [], common_backgroundChoiceMetasFrom: []});
	});

	it("Keeps the increases of a background which cannot be found", () => {
		const totals = {str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8};
		const saved = {mode: "pointbuy", state: picks};
		expect(CharacterSheetStatgen.getAbilityScores({saved, totals, isBackgroundMissing: true})).toEqual({...totals, wis: 10, cha: 9});
		expect(CharacterSheetStatgen.getAbilityScores({saved, totals})).toEqual(totals);
	});
});

describe("Open choices", () => {
	const complete = Parser.ABIL_ABVS.mergeMap((ab, i) => ({[`array_${ab}_abilSelectedScoreIx`]: i}));

	it("Is open if nothing was chosen", () => {
		expect(CharacterSheetStatgen.isComplete({saved: null, background})).toBe(false);
	});

	it("Is open if a score is not assigned", () => {
		expect(CharacterSheetStatgen.isComplete({saved: getSaved("array", {...complete, array_cha_abilSelectedScoreIx: null}), background})).toBe(false);
	});

	it("Is open if the background increase is not assigned", () => {
		expect(CharacterSheetStatgen.isComplete({saved: getSaved("array", {...complete, common_ixAbilityScoreSetBackground: 1}), background})).toBe(false);
	});

	it("Is complete otherwise", () => {
		expect(CharacterSheetStatgen.isComplete({saved: getSaved("array", complete), background})).toBe(true);
		expect(CharacterSheetStatgen.isComplete({saved: getSaved("pointbuy", {}), background: null})).toBe(true);
	});
});

describe("Changes", () => {
	it("Ignores values which are only derived", () => {
		const a = getSaved("array", {common_export_str: 1, common_pulseAsi: true, array_str_abilSelectedScoreIx: null});
		const b = getSaved("array", {array_str_abilSelectedScoreIx: null, common_pulseAsi: false, common_export_str: null});
		expect(CharacterSheetStatgen.isEqual(a, b)).toBe(true);
		expect(CharacterSheetStatgen.isEqual(a, {...b, mode: "manual"})).toBe(false);
	});
});
