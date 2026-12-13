import {getAllEntities, getBackground, getCharacter, getClass, pLoadTestData} from "./charactersheet-test-util.js";

beforeAll(async () => pLoadTestData());

const getReference = () => getCharacter({cls: "Cleric", background: "Acolyte", species: "Dwarf"});

describe("Fixed grants", () => {
	it("Collects background proficiencies", () => {
		expect(getReference().getGrants().proficiencies).toEqual(expect.arrayContaining([
			{type: "skill", value: "insight", level: 1, origin: "background"},
			{type: "skill", value: "religion", level: 1, origin: "background"},
			{type: "tool", value: "calligrapher's supplies", level: 1, origin: "background"},
		]));
	});

	it("Collects class proficiencies", () => {
		const {proficiencies} = getReference().getGrants();
		const getValues = type => proficiencies.filter(it => it.type === type).map(it => it.value);
		expect(getValues("save")).toEqual(["wis", "cha"]);
		expect(getValues("weapon")).toEqual(["simple"]);
		expect(getValues("armor")).toEqual(["light", "medium", "shield"]);
		expect(getValues("language")).toEqual(["common"]);
	});

	it("Does not fail without any selections", () => {
		const grants = getCharacter().getGrants();
		expect(grants.proficiencies).toEqual([]);
		expect(grants.choices).toEqual([]);
	});
});

describe("Choices", () => {
	it("Offers two cleric skills", () => {
		const choice = getReference().getGrants().choices.find(it => it.origin === "class" && it.type === "skill");
		expect(choice.count).toBe(2);
		expect(choice.from).toEqual(["history", "insight", "medicine", "persuasion", "religion"]);
		expect(choice.isComplete).toBe(false);
	});

	it("Applies chosen skills", () => {
		const char = getReference();
		char.doChoose(it => it.origin === "class" && it.type === "skill", ["medicine", "persuasion"]);
		const grants = char.getGrants();
		expect(grants.proficiencies).toContainEqual({type: "skill", value: "medicine", level: 1, origin: "class"});
		expect(grants.choices.find(it => it.origin === "class" && it.type === "skill").isComplete).toBe(true);
	});

	it("Ignores values which are not available, or exceed the count", () => {
		const char = getReference();
		char.doChoose(it => it.origin === "class" && it.type === "skill", ["stealth", "history", "medicine", "persuasion"]);
		const choice = char.getGrants().choices.find(it => it.origin === "class" && it.type === "skill");
		expect(choice.selected).toEqual(["history", "medicine"]);
	});

	it("Retains, but does not apply, choices of a previous class", () => {
		const char = getReference();
		char.doChoose(it => it.origin === "class" && it.type === "skill", ["history", "medicine"]);

		char.resolved.cls = getClass("Wizard");
		expect(char.getGrants().choices.find(it => it.origin === "class" && it.type === "skill").selected).toEqual([]);

		char.resolved.cls = getClass("Cleric");
		expect(char.getGrants().choices.find(it => it.origin === "class" && it.type === "skill").selected).toEqual(["history", "medicine"]);
	});

	it("Offers alternative sets", () => {
		const char = getCharacter({cls: "Monk"});
		expect(char.getGrants().choices.some(it => it.type === "tool")).toBe(false);
		char.doChoose(it => it.type === "set", ["1"]);
		expect(char.getGrants().choices.find(it => it.type === "tool").from).toEqual(["drum", "lute"]);
	});

	it("Offers two standard languages", () => {
		const choice = getReference().getGrants().choices.find(it => it.type === "language");
		expect(choice.count).toBe(2);
		expect(choice.from).toEqual(expect.arrayContaining(["draconic", "dwarvish", "orc"]));
		expect(choice.from).not.toContain("common");
	});

	it("Offers feature options by name", () => {
		const choice = getReference().getGrants().choices.find(it => it.type === "option");
		expect(choice.from).toEqual(["Protector", "Thaumaturge"]);
		expect(choice.label).toBe("Divine Order");
	});

	it("Offers fighting styles and weapon masteries", () => {
		const {choices} = getCharacter({cls: "Fighter"}).getGrants();
		expect(choices.find(it => it.type === "mastery").count).toBe(3);
		expect(choices.find(it => it.type === "feat")).toMatchObject({count: 1, label: "Fighting Style", categories: ["FS"]});
	});

	it("Offers one invocation, without duplicating it as a feature option", () => {
		const {choices} = getCharacter({cls: "Warlock"}).getGrants();
		expect(choices.find(it => it.type === "optionalfeature")).toMatchObject({count: 1, featureTypes: ["EI"]});
		expect(choices.some(it => it.type === "option")).toBe(false);
	});

	it("Offers an origin feat and skill to humans", () => {
		const char = getCharacter({species: "Human"});
		expect(char.getGrants().choices.find(it => it.type === "feat")).toMatchObject({count: 1, categories: ["O"]});
		expect(char.getGrants().choices.find(it => it.type === "size").from).toEqual(["S", "M"]);
		char.doChoose(it => it.type === "feat", ["skilled|xphb"]);
		expect(char.getGrants().choices.find(it => it.type === "skillTool")).toMatchObject({origin: "feat:species:skilled|xphb", count: 3});
	});

	it("Splits chosen skills and tools by type", () => {
		const char = getCharacter({species: "Human"});
		char.doChoose(it => it.type === "feat", ["skilled|xphb"]);
		char.doChoose(it => it.type === "skillTool", ["stealth", "lute"]);
		expect(char.getGrants().proficiencies).toEqual(expect.arrayContaining([
			{type: "skill", value: "stealth", level: 1, origin: "feat:species:skilled|xphb"},
			{type: "tool", value: "lute", level: 1, origin: "feat:species:skilled|xphb"},
		]));
	});

	it("Keeps choices of repeated feats apart", () => {
		const char = getCharacter({background: "Scribe", species: "Human"});
		char.doChoose(it => it.type === "feat", ["skilled|xphb"]);
		char.doChoose(it => it.type === "skillTool" && it.owner === "background", ["arcana"]);
		char.doChoose(it => it.type === "skillTool" && it.owner === "species", ["stealth"]);

		char.resolved.background = getBackground("Acolyte");
		const choices = char.getGrants().choices.filter(it => it.type === "skillTool");
		expect(choices.map(it => [it.owner, it.selected])).toEqual([["species", ["stealth"]]]);
	});

	it("Offers resistances of a choosable legacy", () => {
		const char = getCharacter({species: "Tiefling"});
		char.doChoose(it => it.type === "resist", ["fire"]);
		expect(char.getGrants().defenses.resist).toEqual(["fire"]);
	});
});

describe("Spells", () => {
	const originFeat = "feat:background:magic initiate; cleric|xphb";

	it("Resolves the background feat and its spell choices", () => {
		const grants = getReference().getGrants();
		expect(grants.feats.map(it => it.uid)).toEqual(["magic initiate; cleric|xphb"]);
		const choices = grants.choices.filter(it => it.origin === originFeat && it.type === "spell");
		expect(choices.map(it => [it.filterExpression, it.count])).toEqual([["level=0|class=Cleric", 2], ["level=1|class=Cleric", 1]]);
		expect(grants.choices.find(it => it.origin === originFeat && it.type === "ability").from).toEqual(["int", "wis", "cha"]);
	});

	it("Grants chosen spells with free casts", () => {
		const char = getReference();
		char.doChoose(it => it.filterExpression === "level=0|class=Cleric", ["light|xphb"]);
		char.doChoose(it => it.filterExpression === "level=1|class=Cleric", ["healing word|xphb"]);
		char.doChoose(it => it.origin === originFeat && it.type === "ability", ["wis"]);
		expect(char.getGrants().spells).toEqual([
			{uid: "light|xphb", origin: originFeat, sourceKey: originFeat, ability: "wis", isCantrip: true, freeCasts: null},
			{uid: "healing word|xphb", origin: originFeat, sourceKey: originFeat, ability: "wis", isCantrip: false, freeCasts: {count: 1, recharge: "restLong"}},
		]);
	});

	it("Grants fixed class spells using the class ability", () => {
		expect(getCharacter({cls: "Druid"}).getGrants().spells).toEqual([
			{uid: "speak with animals|xphb", origin: "class", sourceKey: "class", ability: "wis", isCantrip: false, freeCasts: null},
		]);
	});

	it("Withholds spells of higher levels", () => {
		const char = getCharacter({cls: "Wizard", species: "Elf; Drow Lineage"});
		expect(char.getGrants().spells.map(it => it.uid)).toEqual(["dancing lights|xphb"]);
	});
});

describe("Coverage", () => {
	it.each(["classes", "backgrounds", "species", "feats"])("Resolves all available %s", prop => {
		getAllEntities(prop)
			.filter(ent => prop !== "classes" || ent.edition !== "classic")
			.forEach(ent => {
				const char = getCharacter({cls: "Fighter", level: 20});
				if (prop === "feats") {
					char.comp.addCollectionItem("feats", {ref: {name: ent.name, source: ent.source}});
					char.resolved.feats[char.comp.state.feats[0].id] = ent;
				} else char.resolved[{classes: "cls", backgrounds: "background", species: "species"}[prop]] = ent;

				const {choices} = char.getGrants();
				const label = `${ent.name}|${ent.source}`;
				expect([label, choices.filter(it => it.isFreeText)]).toEqual([label, []]);
				expect([label, choices.map(it => it.key).unique().length]).toEqual([label, choices.length]);
			});
	});
});
