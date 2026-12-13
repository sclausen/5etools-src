import "../../js/parser.js";
import "../../js/utils.js";
import "../../js/utils-ui.js";
import "../../js/render.js";
import "../../js/render-dice.js";
import {jest} from "@jest/globals";

describe("Renderer.dice manual mode", () => {
	const pRoll = async input => {
		jest.spyOn(InputUiUtil, "pGetUserNumber").mockImplementation(async opts => input == null
			? null
			: UiUtil.strToNumber(input, 0, {fallbackOnNaN: opts.fallbackOnNaN}));
		globalThis.veT = () => null;
		return Renderer.dice.pRoll2("1d8", {name: "A", label: "B"}, {isResultUsed: true});
	};

	beforeEach(() => Renderer.dice.setIsManualMode(true));
	afterEach(() => {
		Renderer.dice.setIsManualMode(false);
		jest.restoreAllMocks();
	});

	it.each([
		["5", 5],
		["0", 0],
		["abc", null],
		["7 hp", null],
		[null, null],
	])("Reads %j as %j", async (input, expected) => {
		expect(await pRoll(input)).toBe(expected);
	});
});
