import {getCharacter, getFeatByUid, getItem, pLoadTestData} from "./charactersheet-test-util.js";
import {CharacterSheetFoundry} from "../../../js/charactersheet/charactersheet-foundry.js";

beforeAll(async () => pLoadTestData());

const abilityScores = {str: 12, dex: 16, con: 14, int: 12, wis: 16, cha: 16};

const getChar = ({state = {}, subclass = null, feat = null, ...rest}) => {
	const char = getCharacter({...rest, state: {abilityScores, ...state}});
	if (subclass) char.doChoose(it => it.type === "subclass", [subclass]);
	if (feat) {
		char.comp.addCollectionItem("feats", {ref: {name: feat.split("|")[0], source: feat.split("|")[1]}});
		char.resolved.feats[char.comp.state.feats[0].id] = getFeatByUid(feat);
	}
	return char;
};
const getDerived = opts => getChar(opts).getDerived();

describe("Lasting effects", () => {
	const getChanges = entry => CharacterSheetFoundry.getEffects({name: "A", ...entry}).map(it => it.changes.map(({key, value}) => [key, value]));
	const changes = [{key: "system.attributes.ac.bonus", mode: "ADD", value: 1}];

	it("Keeps those of a passive activity", () => {
		expect(getChanges({activities: [{type: "utility", activation: {type: ""}, effects: [{foundryId: "x"}]}], effects: [{foundryId: "x", transfer: true, changes}]})).toHaveLength(1);
	});

	it("Keeps those which always apply", () => {
		expect(getChanges({effects: [{transfer: true, changes}]})).toEqual([[["system.attributes.ac.bonus", "1"]]]);
		expect(getChanges({effects: [{transfer: true, duration: {units: "seconds"}, changes}]})).toHaveLength(1);
		expect(getChanges({})).toEqual([]);
	});

	it.each([
		["which are not transferred", {effects: [{changes}]}],
		["which are disabled", {effects: [{transfer: true, disabled: true, changes}]}],
		["with a duration", {effects: [{transfer: true, duration: {seconds: 60}, changes}]}],
		["which end on a turn", {effects: [{transfer: true, duration: {units: "seconds", expiry: "turnEnd"}, changes}]}],
		["with a status", {effects: [{transfer: true, statuses: ["dodging"], changes}]}],
		["of an activity", {activities: [{type: "utility", activation: {type: "action"}, effects: [{foundryId: "x"}]}], effects: [{foundryId: "x", transfer: true, changes}]}],
		["of an enchantment", {activities: [{type: "enchant", activation: {type: ""}, effects: [{foundryId: "x"}]}], effects: [{foundryId: "x", transfer: true, changes}]}],
		["tied to an activity", {activities: [{effects: [{foundryId: "y", riders: {effect: [{foundryId: "x"}]}}]}], effects: [{foundryId: "x", transfer: true, changes}]}],
		["which are alternatives", {effects: [{transfer: true, changes}, {transfer: true, changes}]}],
		["of an ignored entry", {isIgnored: true, effects: [{transfer: true, changes}]}],
	])("Skips those %s", (_, entry) => {
		expect(getChanges(entry)).toEqual([]);
	});
});

describe("Level scales", () => {
	const advancement = [
		{type: "ScaleValue", title: "Some Die", configuration: {type: "dice", scale: {1: {faces: 6}, 5: {number: 2, faces: 8}}}},
		{type: "ScaleValue", configuration: {identifier: "uses", type: "number", scale: {3: {value: 2}}}},
		{type: "Other"},
	];

	it.each([
		[1, {"scale.some-class.some-die": "1d6"}],
		[6, {"scale.some-class.some-die": "2d8", "scale.some-class.uses": 2}],
	])("Uses the values of level %i", (level, expected) => {
		expect(CharacterSheetFoundry.getScaleVars({scales: CharacterSheetFoundry.getScales({name: "Some Class", advancement}), level})).toEqual(expected);
	});
});

describe("Effects on weapons", () => {
	const changes = [{key: "system.properties", mode: "ADD", value: "fin"}, {key: "system.damage.base.custom.formula", mode: "OVERRIDE", value: "1d6 + @mod"}];
	const restrictions = {type: "weapon", categories: ["simpleM"]};
	const getEntry = ({activity = {}, effect = {}} = {}) => ({
		name: "A",
		activities: [{type: "enchant", restrictions, effects: [{foundryId: "x"}], ...activity}],
		effects: [{foundryId: "x", type: "enchantment", disabled: true, transfer: true, changes, ...effect}],
	});

	it("Keeps those without a duration", () => {
		expect(CharacterSheetFoundry.getWeaponEffects(getEntry())).toEqual([{categories: ["simpleM"], properties: [], isFinesse: true, formulaDamage: "1d6"}]);
	});

	it.each([
		["with a duration", {activity: {duration: {units: "minute", value: "10"}}}],
		["with a timed effect", {effect: {duration: {seconds: 600}}}],
		["on other items", {activity: {restrictions: {type: "armor"}}}],
		["which change nothing known", {effect: {changes: [{key: "name", mode: "OVERRIDE", value: "B"}]}}],
	])("Skips those %s", (_, opts) => {
		expect(CharacterSheetFoundry.getWeaponEffects(getEntry(opts))).toEqual([]);
	});
});

describe("Resources", () => {
	it.each([
		[{system: {"uses.max": "@prof", "uses.recovery": [{period: "lr", type: "recoverAll"}]}}, [{name: "A", formulaMax: "@prof", dice: null, rechargeShort: null, isRechargeLong: true}]],
		[{system: {"uses.max": "2", "uses.recovery": [{period: "lr", type: "recoverAll"}, {period: "sr", type: "formula", formula: "1"}]}}, [{name: "A", formulaMax: "2", dice: null, rechargeShort: 1, isRechargeLong: true}]],
		[{system: {"uses.max": "1", "uses.recovery": [{period: "sr", type: "recoverAll"}]}}, [{name: "A", formulaMax: "1", dice: null, rechargeShort: "all", isRechargeLong: false}]],
		[{system: {"uses.max": "@scale.a.b"}}, [{name: "A", formulaMax: "@scale.a.b", dice: null, rechargeShort: null, isRechargeLong: false}]],
		[{entryData: {resources: [{name: "B", type: "dicePool", recharge: "restShort", count: "floor(<$level$> / 2) + PB", faces: "8"}]}}, [{name: "B", formulaMax: "floor(@level / 2) + @prof", dice: "d8", rechargeShort: "all", isRechargeLong: true}]],
		[{system: {"uses.max": "20", "uses.spent": 20, "uses.recovery": [{period: "lr", type: "loseAll"}]}}, []],
		[{system: {"uses.max": "1", "uses.recovery": [{period: "lr", type: "loseAll"}]}}, []],
		[{isIgnored: true, system: {"uses.max": "1"}}, []],
	])("Reads %j", (entry, expected) => {
		expect(CharacterSheetFoundry.getResources({name: "A", ...entry})).toEqual(expected);
	});
});

describe("Formulas", () => {
	const vars = {"abilities.wis.mod": -1, "prof": 3, "details.level": 5};

	it.each([
		["10", 10],
		["(max(1,@abilities.wis.mod))", 1],
		["13 + @abilities.wis.mod", 12],
		["2 * @details.level", 10],
		["@prof", 3],
		["@scale.monk.unarmored-movement", null],
		["1d8[radiant]", null],
		["true", null],
		["unarmoredBard", null],
		["", null],
	])("Evaluates %s to %p", (formula, expected) => {
		expect(CharacterSheetFoundry.getEvaluated({formula, vars})).toBe(expected);
	});
});

describe("Effects on values", () => {
	it.each([["mobile|phb", 40], ["speedy|xphb", 40], ["boon of speed|xphb", 60]])("Applies %s to speed", (feat, expected) => {
		expect(getDerived({cls: "Fighter", feat}).speed.total).toBe(expected);
	});

	it("Names and links the source", () => {
		const {speed} = getDerived({cls: "Fighter", feat: "mobile|phb"});
		expect(speed.parts.at(-1)).toMatchObject({
			label: "Mobile",
			value: 10,
			source: {name: "Mobile", ref: {page: "feats.html", source: "PHB", hash: "mobile_phb", name: "Mobile"}},
		});
		expect(speed.isModified).toBe(false);
	});

	it("Does not count the unarmored movement of a monk twice", () => {
		expect(getDerived({cls: "Monk", level: 7, feat: "mobile|phb"}).speed.total).toBe(30 + 15 + 10);
	});

	it("Applies class features from their level", () => {
		expect(getDerived({cls: "Barbarian", level: 4}).speed.total).toBe(30);
		expect(getDerived({cls: "Barbarian", level: 5}).speed.total).toBe(40);
		expect(getDerived({cls: "Paladin", level: 6}).saves.str.total).toBe(4);
	});

	it("Applies hit points per level, class level, and at once", () => {
		const base = getDerived({cls: "Fighter", level: 5}).hpMax.total;
		expect(getDerived({cls: "Fighter", level: 5, feat: "tough|xphb"}).hpMax.total).toBe(base + 10);
		expect(getDerived({cls: "Fighter", level: 5, feat: "tough|phb"}).hpMax.total).toBe(base + 10);
		expect(getDerived({cls: "Fighter", level: 5, species: "Dwarf"}).hpMax.total).toBe(base + 5);
		expect(getDerived({cls: "Fighter", level: 5, feat: "boon of fortitude|xphb"}).hpMax.total).toBe(base + 40);

		const levels = {levels: ["Fighter", "Sorcerer", "Sorcerer", "Sorcerer"]};
		expect(getDerived({...levels, subclass: "draconic|xphb"}).hpMax.total).toBe(getDerived(levels).hpMax.total + 3);
	});

	it("Applies chosen options only", () => {
		const char = getChar({cls: "Cleric"});
		expect(char.getDerived().skills.arcana.total).toBe(1);
		char.doChoose(it => it.type === "option", ["Thaumaturge"]);
		const {skills} = char.getDerived();
		expect([skills.arcana.total, skills.religion.total, skills.history.total]).toEqual([4, 4, 1]);
	});

	it("Applies initiative, attacks, and checks of an ability", () => {
		expect(getDerived({cls: "Ranger", level: 3, subclass: "gloom stalker|xphb"}).initiative.total).toBe(6);
		const items = ["Longbow", "Dagger"].mergeMap((name, i) => ({[`i${i}`]: {ent: getItem(name)}}));
		expect(getDerived({cls: "Fighter", feat: "archery|xphb", items}).weapons.map(it => it.attack.total)).toEqual([7, 5]);
		expect(getDerived({cls: "Ranger", level: 3, subclass: "fey wanderer|xphb"}).skills.persuasion.total).toBe(6);
	});

	it("Applies armor class bonuses, and formulas without armor", () => {
		expect(getDerived({cls: "Fighter", feat: "defense|xphb", items: {a: {ent: getItem("Chain Mail")}}}).ac.total).toBe(17);

		const tortle = getChar({cls: "Fighter"});
		tortle.resolved.species = {name: "Tortle", source: "TTP", speed: 30};
		expect(tortle.getDerived().ac.total).toBe(17);
		expect(tortle.getDerived().ac.parts).toEqual([expect.objectContaining({label: "Natural Armor", value: 17})]);
	});

	it("Extends senses, or grants them", () => {
		expect(getDerived({cls: "Monk", level: 3, subclass: "shadow|xphb"}).senses).toEqual(["Darkvision 60 ft."]);
		expect(getDerived({cls: "Monk", level: 3, subclass: "shadow|xphb", species: "Elf"}).senses).toEqual(["Darkvision 120 ft."]);
	});

	it("Grants resistances", () => {
		const {defenseSources} = getDerived({cls: "Cleric", level: 17, subclass: "war|xphb"});
		expect(defenseSources.resist).toEqual({bludgeoning: ["Avatar of Battle"], piercing: ["Avatar of Battle"], slashing: ["Avatar of Battle"]});
	});

	it("Grants resistances of passive auras", () => {
		expect(getDerived({cls: "Paladin", level: 7, subclass: "ancients|xphb"}).defenses.resist).toEqual(["necrotic", "psychic", "radiant"]);
	});

	it("Lists the effects which change values, to switch them off", () => {
		const char = getChar({cls: "Ranger", level: 3, subclass: "gloom stalker|xphb", species: "Dwarf"});
		const {effects, senses} = char.getDerived();
		expect(effects.map(it => it.source.name)).toEqual(expect.arrayContaining(["Umbral Sight", "Dread Ambusher", "Dwarven Toughness"]));
		expect(senses).toEqual(["Darkvision 180 ft."]);

		char.comp.setObjectValue("effectsDisabled", effects.find(it => it.source.name === "Umbral Sight").id, true);
		const derived = char.getDerived();
		expect(derived.senses).toEqual(["Darkvision 120 ft."]);
		expect(derived.effects.find(it => it.source.name === "Umbral Sight").isDisabled).toBe(true);

		expect(getDerived({cls: "Bard", level: 2}).effects.map(it => it.source.name)).not.toContain("Jack of All Trades");
	});

	it("Can be switched off", () => {
		const char = getChar({cls: "Fighter", feat: "mobile|phb"});
		const {effectId} = char.getDerived().speed.parts.at(-1);
		char.comp.setObjectValue("effectsDisabled", effectId, true);
		const {speed} = char.getDerived();
		expect(speed.total).toBe(30);
		expect(speed.parts).toHaveLength(1);
		expect(speed.partsDisabled).toEqual([expect.objectContaining({label: "Mobile", value: 10, effectId})]);
	});
});
