# Python interface contract
Frontend imports `from backend import api` in real mode, `from frontend import mock_data as api` in explicit mock mode. Both expose the same functions. No HTTP API. All returned records are plain dictionaries/lists; IDs integers, timestamps ISO strings. Expected errors raise ValueError (validation) or RuntimeError (sanitized connection/database failure); UI catches and displays them. Never include passwords in errors or logs. Internal connection uses .env. Target config is runtime only.

## Functions
| Signature | Return |
|---|---|
| test_connection(config) | bool (True on success, otherwise exception) |
| discover_schema(config) | {source_id, asset_count, column_count, dependency_count} (imports atomically) |
| get_sources() | list of {source_id, source_name, database_name, schema_name} |
| get_assets(source_id) | list of {asset_id, source_id, schema_name, asset_name, asset_type, criticality, description} (active only) |
| get_columns(asset_id) | list of {column_id, asset_id, column_name, data_type, is_primary_key, is_nullable} (active only) |
| update_asset(asset_id, criticality, description) | updated asset dict |
| add_dependency(upstream_asset_id, downstream_asset_id, dependency_type) | dependency dict |
| get_dependencies(source_id) | list of {dependency_id, upstream_asset_id, downstream_asset_id, dependency_type, origin} (active only) |
| analyze_impact(asset_id, column_id, change_type, proposed_name=None, proposed_data_type=None) | assessment dict below; saves atomically |
| get_history(source_id) | list of assessment dicts, newest first |
| get_assessment(assessment_id) | assessment dict |
| get_statistics(source_id) | {asset_count, column_count, dependency_count, assessment_count, high_risk_count} |

Config example (fictional):
```python
config = dict(source_name='Demo', host='localhost', port=5432, database_name='ecommerce_db', schema_name='public', username='datatrace_reader', password='runtime input')
```
Assessment example (illustrative only):
```json
{"assessment_id":1,"change_id":1,"asset_id":1,"column_id":1,"change_type":"DELETE","risk_score":85,"risk_level":"HIGH","affected_count":2,"affected_assets":[{"asset_id":2,"asset_name":"orders","dependency_depth":1,"impact_level":"DIRECT","impact_reason":"Downstream dependency"},{"asset_id":3,"asset_name":"payments","dependency_depth":2,"impact_level":"INDIRECT","impact_reason":"Downstream dependency"}],"recommendations":["Review foreign keys and dependent queries"],"assessed_at":"2026-11-28T12:00:00+00:00"}
```
Example score assumes target or affected asset has HIGH criticality. All keys must exist in mock and real output. History includes affected_assets; optimize later if necessary. UI must avoid re-running write operations on Streamlit reruns: use form submission and session state. Backend uses parameterized SQL, validates source ownership and closes connections. Schema discovery uses PostgreSQL catalogs or information_schema, with schema-qualified names and correct composite FK handling. No SQL generated from untrusted user input except safely composed identifiers where necessary.
