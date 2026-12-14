import {getAllEntities, getBackground, getCharacter, getClass, getSubclasses, pLoadTestData} from "./charactersheet-test-util.js";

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

		char.setClass(getClass("Wizard"));
		expect(char.getGrants().choices.find(it => it.origin === "class" && it.type === "skill").selected).toEqual([]);

		char.setClass(getClass("Cleric"));
		expect(char.getGrants().choices.find(it => it.origin === "class" && it.type === "skill").selected).toEqual(["history", "medicine"]);
	});

	it("Offers alternative sets", () => {
		const char = getCharacter({cls: "Monk"});
		expect(char.getGrants().choices.some(it => it.type === "tool")).toBe(false);
		char.doChoose(it => it.type === "set", ["1"]);
		expect(char.getGrants().choices.find(it => it.type === "tool").from).toEqual(Renderer.generic.FEATURE__TOOLS_MUSICAL_INSTRUMENTS);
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
		expect(char.getDerived().defenses.resist).toEqual(["fire"]);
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

	it("Grants Hellish Rebuke to an infernal tiefling from level 3", () => {
		const getUids = level => getCharacter({cls: "Monk", level, species: "Tiefling; Infernal Legacy"}).getGrants().spells.map(it => it.uid);
		expect(getUids(2)).not.toContain("hellish rebuke|xphb");
		expect(getUids(3)).toContain("hellish rebuke|xphb");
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
				} else if (prop === "classes") char.setClass(ent);
				else char.resolved[{backgrounds: "background", species: "species"}[prop]] = ent;

				const {choices} = char.getGrants();
				const label = `${ent.name}|${ent.source}`;
				expect([label, choices.filter(it => it.isFreeText)]).toEqual([label, []]);
				expect([label, choices.map(it => it.key).unique().length]).toEqual([label, choices.length]);
			});
	});
});

describe("Levels", () => {
	const getChoices = (char, type) => char.getGrants().choices.filter(it => it.type === type);

	it("Offers a subclass from the level at which the class gains it", () => {
		expect(getChoices(getCharacter({cls: "Fighter", level: 2}), "subclass")).toEqual([]);
		const [choice] = getChoices(getCharacter({cls: "Fighter", level: 3}), "subclass");
		expect(choice).toMatchObject({count: 1, owner: "class"});
		expect(choice.from).toEqual(expect.arrayContaining(["eldritch knight|xphb", "banneret|frhof"]));
		expect(choice.from).not.toContain("eldritch knight|phb");
	});

	it("Retains a subclass which is no longer available", () => {
		const char = getCharacter({cls: "Fighter", level: 3});
		char.comp.setChoice(getChoices(char, "subclass")[0].key, ["odd knight|mybrew"]);
		const [choice] = getChoices(char, "subclass");
		expect(choice.selected).toEqual(["odd knight|mybrew"]);
		expect(choice.displays["odd knight|mybrew"]).toBe("Odd Knight (not found)");
		expect(char.getGrants().classes[0]).toMatchObject({subclass: null, subclassName: "Odd Knight (not found)"});
	});

	it("Grants subclass spells by class level", () => {
		const char = getCharacter({cls: "Cleric", level: 5});
		char.doChoose(it => it.type === "subclass", ["life|xphb"]);
		const spells = char.getGrants().spells;
		expect(spells.map(it => it.uid)).toEqual(expect.arrayContaining(["bless|xphb", "revivify|xphb"]));
		expect(spells.map(it => it.uid)).not.toContain("death ward|xphb");
		expect(spells.find(it => it.uid === "bless|xphb")).toMatchObject({sourceKey: "class", ability: "wis"});
	});

	it("Uses the class level, not the character level", () => {
		const char = getCharacter({levels: ["Fighter", "Fighter", "Fighter", "Cleric", "Cleric", "Cleric"]});
		char.doChoose(it => it.type === "subclass" && it.owner === "class:cleric_xphb", ["life|xphb"]);
		const uids = char.getGrants().spells.map(it => it.uid);
		expect(uids).toContain("bless|xphb");
		expect(uids).not.toContain("revivify|xphb");
	});

	it("Offers subclass progressions", () => {
		const char = getCharacter({cls: "Fighter", level: 7});
		char.doChoose(it => it.type === "subclass", ["battle master|xphb"]);
		expect(getChoices(char, "optionalfeature")).toEqual([expect.objectContaining({label: "Maneuvers", count: 5})]);
		char.doChoose(it => it.type === "subclass", ["champion|xphb"]);
		expect(getChoices(char, "optionalfeature")).toEqual([]);
		expect(getChoices(char, "feat").filter(it => it.label === "Fighting Style").length).toBe(2);
	});

	it("Offers a feat for each ability score improvement, and keeps their choices apart", () => {
		const char = getCharacter({cls: "Cleric", level: 8});
		const asis = getChoices(char, "feat").filter(it => it.label.startsWith("Ability Score Improvement"));
		expect(asis.map(it => it.label)).toEqual(["Ability Score Improvement (Level 4)", "Ability Score Improvement (Level 8)"]);
		expect(asis[0]).toMatchObject({count: 1, categories: ["G"], suggestions: ["ability score improvement|xphb"]});
		asis.forEach(({key}) => char.comp.setChoice(key, ["ability score improvement|xphb"]));

		const sets = getChoices(char, "set").filter(it => it.ownerName === "Ability Score Improvement");
		expect(sets.length).toBe(2);
		expect(Object.values(sets[0].displays)).toEqual(["+2 to one ability", "+1 to two abilities"]);
		char.comp.setChoice(sets[0].key, ["0"]);
		char.comp.setChoice(sets[1].key, ["1"]);

		const [first, second] = getChoices(char, "abilityScore");
		expect([first.count, second.count]).toEqual([1, 2]);
		char.comp.setChoice(first.key, ["wis"]);
		char.comp.setChoice(second.key, ["wis", "con"]);
		expect(char.getGrants().abilityIncreases.map(it => [it.ability, it.amount, it.max])).toEqual([["wis", 2, 20], ["wis", 1, 20], ["con", 1, 20]]);
	});

	it("Offers an epic boon at level 19", () => {
		const char = getCharacter({cls: "Cleric", level: 19});
		expect(getChoices(char, "feat").filter(it => it.categories?.includes("EB"))).toEqual([expect.objectContaining({label: "Epic Boon", count: 1})]);
	});

	it("Limits the proficiencies of further classes", () => {
		const char = getCharacter({levels: ["Wizard", "Fighter"]});
		const {proficiencies, choices} = char.getGrants();
		const getValues = type => proficiencies.filter(it => it.type === type).map(it => it.value);
		expect(getValues("save")).toEqual(["int", "wis"]);
		expect(getValues("armor")).toEqual(["light", "medium", "shield"]);
		expect(getValues("weapon")).toEqual(["simple", "martial"]);
		expect(choices.filter(it => it.type === "skill").map(it => it.owner)).toEqual(["class"]);
		expect(choices.find(it => it.type === "mastery")).toMatchObject({owner: "class:fighter_xphb", ownerName: "Fighter"});
	});

	it("Offers the skill of a further class", () => {
		const char = getCharacter({levels: ["Wizard", "Bard"]});
		expect(getChoices(char, "skill").find(it => it.owner === "class:bard_xphb")).toMatchObject({count: 1});
	});

	it("Lets chosen spellbook spells be prepared", () => {
		const char = getCharacter({cls: "Wizard", level: 3});
		char.doChoose(it => it.type === "subclass", ["evoker|xphb"]);
		const choice = getChoices(char, "spell")[0];
		char.comp.setChoice(choice.key, ["shatter|xphb"]);
		expect(char.getGrants().spells.find(it => it.uid === "shatter|xphb")).toMatchObject({isPreparable: true, sourceKey: "class"});
	});

	it("Gives subclass spells with their own ability a separate source", () => {
		const char = getCharacter({cls: "Monk", level: 3});
		char.doChoose(it => it.type === "subclass", ["shadow|xphb"]);
		expect(char.getGrants().spells.find(it => it.uid === "darkness|xphb")).toMatchObject({sourceKey: "subclass:monk_xphb", ability: "wis"});
	});

	it("Offers only options which have to be chosen", () => {
		const char = getCharacter({cls: "Monk", level: 3});
		char.doChoose(it => it.type === "subclass", ["kensei|xge"]);
		expect(getChoices(char, "option")).toEqual([]);
	});

	it("Tells options of unnamed features apart", () => {
		const char = getCharacter({cls: "Barbarian", level: 14});
		char.doChoose(it => it.type === "subclass", ["storm herald|xge"]);
		const choices = getChoices(char, "option");
		expect(choices.map(it => it.label)).toEqual(["Path of the Storm Herald", "Path of the Storm Herald (Level 6)", "Path of the Storm Herald (Level 14)"]);
		char.comp.setChoice(choices[1].key, ["Desert"]);
		char.comp.setChoice(choices[2].key, ["Sea"]);
		expect(char.getGrants().featureOptions.map(it => [it.level, it.name])).toEqual([[6, "Desert"], [14, "Sea"]]);
	});

	it("Keeps feat choices with their class when the first class changes", () => {
		const char = getCharacter({levels: [...new Array(4)].map(() => "Fighter").concat([...new Array(4)].map(() => "Wizard"))});
		const getAsis = () => getChoices(char, "feat").filter(it => it.label.startsWith("Ability Score Improvement"));
		getAsis().forEach(({key}) => char.comp.setChoice(key, ["ability score improvement|xphb"]));
		getChoices(char, "set").forEach(({key}) => char.comp.setChoice(key, ["0"]));
		getChoices(char, "abilityScore").forEach(({key}, i) => char.comp.setChoice(key, [["str", "int"][i]]));
		expect(char.getGrants().abilityIncreases.map(it => it.ability)).toEqual(["str", "int"]);

		char.setClass(getClass("Wizard"));
		expect(char.getGrants().abilityIncreases.map(it => it.ability)).toEqual(["int"]);
	});

	it("Resolves every class and subclass at every level", () => {
		getAllEntities("classes")
			.filter(ent => ent.edition !== "classic")
			.forEach(ent => {
				[null, ...getSubclasses(ent)].forEach(subclass => {
					const char = getCharacter({cls: "Fighter", level: 20});
					char.setClass(ent);
					const levels = char.comp.state.levels;
					[3, 7, 11, 20].forEach(level => {
						char.comp.state.levels = levels.slice(0, level);
						const choice = char.getGrants().choices.find(it => it.type === "subclass");
						const uid = subclass ? `${subclass.shortName}|${subclass.source}`.toLowerCase() : null;
						if (uid && choice.from.includes(uid)) char.comp.setChoice(choice.key, [uid]);

						const label = `${ent.name}|${ent.source} ${uid} ${level}`;
						const {choices} = char.getGrants();
						expect([label, choices.filter(it => it.isFreeText)]).toEqual([label, []]);
						expect([label, choices.map(it => it.key).unique().length]).toEqual([label, choices.length]);
						expect([label, Number.isFinite(char.getDerived().hpMax.total)]).toEqual([label, true]);
					});
				});
			});
	});
});
