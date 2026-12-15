# Application architecture

The Angular source is organized around shared infrastructure and domain features:

```text
src/app/
  core/
    auth/
      data-access/  # Typed user repository and Firestore converter
      guards/
      models/
      pages/
      state/        # Current-user and profile state
      ui/
    firebase/       # Firebase initialization and configuration
    runtime/        # App-wide runtime fallbacks
  features/
    admin/
      pages/
      state/        # Admin directory state
      ui/           # Presentational components using inputs/outputs
    bugs/
      data-access/  # Firestore repository and converter
      models/
      pages/
      state/
    settings/
      pages/
      state/
    test-cases/
      models/
      pages/
      state/        # In-memory state; no Firestore persistence
    workspace/
      pages/
```

## Layer responsibilities

- **Data access** owns Firestore APIs and document conversion. Components and state services should use repositories rather than calling Firestore directly.
- **State** coordinates feature data and UI state. For example, `BugService` uses `BugRepository`, and `AdminUsersStore` uses the shared `UserRepository`.
- **Pages** compose feature behavior for routes. Presentational UI components receive values through inputs and report user actions through outputs; they do not inject Firestore services.
- A feature only needs the layers relevant to its behavior. Test cases currently use in-memory state, so they do not have a Firestore repository.

`@app/*` is an alias for `src/app/*`. The `src/app/models/index.ts` barrel remains as a compatibility export for shared model imports.

## Admin route

`/admin/users` is the canonical user-management route, combining the directory and role overview. `/admin/users-table` is retained as a legacy redirect to `/admin/users`.

## References

These sources inform the feature-oriented structure and layer boundaries described above; this project uses a lightweight adaptation rather than implementing a strict Clean Architecture or Domain-Driven Design architecture.

- [Angular coding style guide: organize your project by feature areas](https://angular.dev/style-guide#organize-your-project-by-feature-areas)
- [Angular Signals guide](https://angular.dev/guide/signals)
- [FirestoreDataConverter API reference](https://firebase.google.com/docs/reference/js/firestore.firestoredataconverter)
- [*Clean Architecture* — Robert C. Martin](https://www.informit.com/store/clean-architecture-a-craftsmans-guide-to-software-9780134494166)
- [*Domain-Driven Design* — Eric Evans](https://www.informit.com/store/domain-driven-design-tackling-complexity-in-the-heart-9780321125217)

## Relationship to the Angular style guide

The folder structure follows the guide's feature-area principle: code is grouped under `core/` or its domain feature instead of keeping application-wide `services/`, `components/`, and `models/` folders. Within some features, folders such as `data-access/`, `state/`, `pages/`, and `ui/` make the boundaries requested for this project explicit. This is a deliberate extension, not a literal application of the guide, which generally favors grouping related files together and cautions against directories based only on code type.
