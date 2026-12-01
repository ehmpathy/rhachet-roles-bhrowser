## status

never sent. https://github.com/ehmpathy/rhachet/issues/729 (open) already asks for the weave cycle fix, so this task was dropped from the radio queue as a duplicate (`.behavior/.radio/record.f7f4f1a9105f4411.json`). kept for one detail #729 lacks: at 1.55.0 the pinned `helpful-errors@1.5.3` and `domain-objects@0.31.9` also carry cycles. a human may add that to #729 as a comment.

## what

rhachet@1.55.0 ships require cycles that dpdm reports in any consumer that walks node_modules (the declapract `test:lint:cycles` check, `.dpdmrc.yaml exclude: []`):

- `dist/domain.operations/weave/enweaveOneStitcher.js` <-> `enweaveOneChoice.js`, `enweaveOneCycle.js`, `enweaveOneFanout.js`, `enweaveOneRoute.js`

it also pins older deps whose own cycles reach consumers only through rhachet:

- `helpful-errors@1.5.3`: `HelpfulError.js` <-> `withHelpfulError.js`
- `domain-objects@0.31.9`: `DomainObject.js` <-> `hydrate/hydrateNestedDomainObjects.js` (+ `inherit/isOfDomainObject.js`)

## why

each `rhachet-roles-*` package imports `Role` / `RoleRegistry` from rhachet, so dpdm walks into it. consumers must add a `.dpdmrc.yaml` exclude for rhachet (seen in rhachet-roles-bhrowser and rhachet-roles-ghlitch) to keep lint green.

## the shape of the fix

- break the enweaveOne* cycle: lift the shared dispatch into its own module, or inject the per-kind weavers into enweaveOneStitcher
- bump helpful-errors and domain-objects to versions without the cycle (consumers already pin helpful-errors@1.7.5 and domain-objects@0.34.0, both clean)
- then consumers drop their `\.pnpm/rhachet@` exclude
