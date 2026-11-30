"""Builds docs/api/worksphere.postman_collection.json from apps/api/openapi.yaml.

Run from the repository root: python scripts/openapi_to_postman.py
"Sign in (run first)" stores the access token and organization id for every other request.
"""

import json
import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
spec = yaml.safe_load((ROOT / "apps/api/openapi.yaml").read_text(encoding="utf-8"))
KNOWN_VARS = {"orgId", "projectId", "taskId"}

EXAMPLE_BODIES = {
    ("post", "/auth/login"): {"email": "pm@acme.test", "password": "Password123!"},
    ("post", "/auth/refresh"): {"refreshToken": "{{refreshToken}}"},
    ("post", "/orgs/{orgId}/projects"): {"name": "Mobile app", "description": "", "priority": "high", "dueDate": "2027-03-31"},
    ("post", "/orgs/{orgId}/projects/{projectId}/tasks"): {"title": "Write release notes", "priority": "medium"},
    ("patch", "/orgs/{orgId}/tasks/{taskId}"): {"version": 1, "status": "in_progress"},
    ("post", "/orgs/{orgId}/tasks/{taskId}/comments"): {"body": "Looks good to me."},
    ("post", "/orgs/{orgId}/invitations"): {"email": "new.person@acme.test", "role": "member"},
    ("post", "/orgs/{orgId}/teams"): {"name": "Design"},
    ("post", "/orgs/{orgId}/workflow-rules"): {
        "name": "High priority goes to the PM", "trigger": "task.created", "conditions": {"priority": "high"},
        "actions": [{"type": "add_comment", "body": "Flagged as high priority."}],
    },
    ("post", "/orgs/{orgId}/webhooks"): {"url": "https://example.com/hooks/worksphere", "events": ["task.created"]},
}

SIGN_IN_SCRIPT = [
    "pm.test('signed in', () => pm.response.to.have.status(200));",
    "const d = pm.response.json().data;",
    "pm.collectionVariables.set('accessToken', d.accessToken);",
    "pm.collectionVariables.set('refreshToken', d.refreshToken);",
    "if (d.user.memberships.length) pm.collectionVariables.set('orgId', d.user.memberships[0].orgId);",
]
REFRESH_SCRIPT = [
    "if (pm.response.code === 200) {",
    "  const d = pm.response.json().data;",
    "  pm.collectionVariables.set('accessToken', d.accessToken);",
    "  pm.collectionVariables.set('refreshToken', d.refreshToken);",
    "}",
]
SHAPE_SCRIPT = [
    "pm.test('has a request id', () => pm.expect(pm.response.headers.get('X-Request-Id')).to.be.ok);",
    "if (pm.response.code >= 400 && (pm.response.headers.get('Content-Type') || '').includes('json')) {",
    "  pm.test('error has the standard shape', () => {",
    "    const e = pm.response.json().error;",
    "    pm.expect(e.code).to.be.a('string');",
    "    pm.expect(e.message).to.be.a('string');",
    "  });",
    "}",
]


def to_postman_path(template: str) -> tuple[str, list[str], list[dict]]:
    variables = []
    segments = []
    for seg in template.strip("/").split("/"):
        m = re.fullmatch(r"\{(\w+)\}", seg)
        if m:
            name = m.group(1)
            segments.append(f":{name}")
            value = "{{%s}}" % name if name in KNOWN_VARS else ("acme" if name == "orgSlug" else "")
            variables.append({"key": name, "value": value})
        else:
            segments.append(seg)
    return "{{baseUrl}}/" + "/".join(segments), ["{{baseUrl}}", *segments], variables


folders: dict[str, list] = {}
for template, ops in spec["paths"].items():
    for method in ("get", "post", "patch", "delete"):
        op = ops.get(method)
        if not op:
            continue
        raw, path, variables = to_postman_path(template)
        request: dict = {"method": method.upper(), "header": [], "url": {"raw": raw, "host": [path[0]], "path": path[1:], "variable": variables}}
        name = op.get("summary", f"{method.upper()} {template}")
        item: dict = {"name": name, "request": request}
        body = EXAMPLE_BODIES.get((method, template))
        if body is not None:
            request["header"].append({"key": "Content-Type", "value": "application/json"})
            request["body"] = {"mode": "raw", "raw": json.dumps(body, indent=2), "options": {"raw": {"language": "json"}}}
        if op.get("security") == []:
            request["auth"] = {"type": "noauth"}
        if (method, template) == ("post", "/auth/login"):
            item["name"] = "Sign in (run first)"
            item["event"] = [{"listen": "test", "script": {"type": "text/javascript", "exec": SIGN_IN_SCRIPT}}]
        if (method, template) == ("post", "/auth/refresh"):
            item["event"] = [{"listen": "test", "script": {"type": "text/javascript", "exec": REFRESH_SCRIPT}}]
        folders.setdefault(op.get("tags", ["Other"])[0], []).append(item)

collection = {
    "info": {
        "name": "WorkSphere API",
        "description": "Generated from apps/api/openapi.yaml by scripts/openapi_to_postman.py. Run 'Sign in (run first)'; it saves the token and organization id. Set projectId and taskId from a list response.",
        "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    "auth": {"type": "bearer", "bearer": [{"key": "token", "value": "{{accessToken}}", "type": "string"}]},
    "event": [{"listen": "test", "script": {"type": "text/javascript", "exec": SHAPE_SCRIPT}}],
    "variable": [{"key": k, "value": v} for k, v in [("baseUrl", "http://localhost:4000/api/v1"), ("accessToken", ""), ("refreshToken", ""), ("orgId", ""), ("projectId", ""), ("taskId", "")]],
    "item": [{"name": tag, "item": items} for tag, items in folders.items()],
}
out = ROOT / "docs/api/worksphere.postman_collection.json"
out.write_text(json.dumps(collection, indent=2) + "\n", encoding="utf-8")
print(f"wrote {out.relative_to(ROOT)}: {sum(len(f['item']) for f in collection['item'])} requests in {len(folders)} folders")
