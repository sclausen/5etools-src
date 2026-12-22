import {CharacterSheetUiModuleBase} from "./charactersheet-ui-util.js";
import {CharacterSheetUiTabSpells} from "./charactersheet-ui-tab-spells.js";

export class CharacterSheetBuilderClassSpells extends CharacterSheetUiModuleBase {
	constructor ({ui, fnFilter = null}) {
		super({ui});
		this._fnFilter = fnFilter;
	}

	_getGroups (ctx) {
		return ctx.derived.casters
			.filter(caster => !this._fnFilter || this._fnFilter(caster))
			.flatMap(caster => {
				const {origin, classHash, name, spellListName, maxSpellLevel} = caster;
				const {cantrips, prepared} = CharacterSheetUiTabSpells.getCounts({spells: ctx.spells, caster});
				const spellsClass = ctx.spells.filter(it => !it.isGranted && it.sourceKey === origin);
				const ptLevels = [...new Array(Math.max(1, maxSpellLevel))].map((_, i) => i + 1).join(";");

				return [
					{
						name: `${name} Cantrips`,
						classHash,
						count: cantrips,
						filterExpression: `level=0|class=${spellListName}`,
						spells: spellsClass.filter(it => it.ent?.level === 0),
					},
					{
						name: `${name} Spells`,
						classHash,
						count: prepared,
						filterExpression: `level=${ptLevels}|class=${spellListName}`,
						spells: spellsClass.filter(it => it.ent?.level !== 0),
					},
				];
			})
			.filter(it => it.count.max || it.spells.length);
	}

	isEmpty (ctx) { return !this._getGroups(ctx).length; }

	getCntOpen (ctx) {
		return this._getGroups(ctx).filter(({count}) => count.max != null && count.current < count.max).length;
	}

	render (parent) {
		this._wrp = veT`<div></div>`.vee.appendTo(parent);
	}

	update (ctx) {
		const groups = this._getGroups(ctx);
		this._doIfChanged({
			ident: "groups",
			data: groups.map(({name, count, filterExpression, spells}) => [name, count, filterExpression, spells.map(it => it.id)]),
			fn: () => {
				this._wrp.vee.empty();
				groups.forEach(group => this._getEleGroup(group).vee.appendTo(this._wrp));
			},
		});
	}

	_getEleGroup ({name, classHash, count, filterExpression, spells}) {
		const chips = spells
			.map(({id, ref, ent}) => {
				const spellName = (ent?.name || ref.name).qq();
				return veT`<button class="ve-btn ve-btn-xs ve-btn-default ve-active ve-mr-1 ve-mb-1" title="Remove ${spellName}">${spellName} <span class="glyphicon glyphicon-remove"></span></button>`
					.vee.onn("click", () => this._comp.removeCollectionItem("spells", id));
			});

		const btnAdd = veT`<button class="ve-btn ve-btn-xs ve-btn-primary ve-mb-1">Choose...</button>`
			.vee.onn("click", async () => {
				const comp = this._comp;
				const refs = await this._ui.pickers.pGetUserSpells({filterExpression, spellsKnown: this._ui.ctx.spells, refsSelected: spells.map(it => it.ref)});
				CharacterSheetUiTabSpells.doSetSpells({comp, spells, refs, classHash});
			});

		return veT`<div class="ve-charsheet__choice ve-mb-2 ${count.max != null && count.current < count.max ? "ve-charsheet__choice--open" : ""}">
			<div class="ve-flex-v-center ve-mb-1">
				<div class="ve-bold ve-mr-2">${name.qq()}</div>
				<div class="ve-muted ve-small">${CharacterSheetUiTabSpells.getCountDisplay(count)}</div>
			</div>
			<div class="ve-flex ve-flex-wrap">${chips}${btnAdd}</div>
		</div>`;
	}
}
