"""Regression tests for Cloud Run cost and rollout policy."""

import json
from pathlib import Path

import yaml


ROOT = Path(__file__).parents[2]


def _steps() -> list[dict]:
    return yaml.safe_load((ROOT / "cloudbuild.yaml").read_text())["steps"]


def _index_of(fragment: str) -> int:
    """Locate a step by what it does, so inserting steps cannot silently
    repoint an assertion at the wrong one."""
    matches = [i for i, step in enumerate(_steps()) if fragment in json.dumps(step)]
    assert len(matches) == 1, (
        f"expected exactly one build step containing {fragment!r}, found {len(matches)}"
    )
    return matches[0]


def _step(fragment: str) -> dict:
    return _steps()[_index_of(fragment)]


def test_cloud_sdk_steps_are_pinned_to_a_tagged_image():
    """The rollout steps run `python3` inside cloud-sdk. `latest` is a moving target:
    592.0.0 (2026-11-03) dropped the system python3 and the builds for #359 and #360
    died with exit 127 after creating a 0%-traffic candidate nobody promoted."""
    images = [
        step["name"]
        for step in _steps()
        if step["name"].startswith("gcr.io/google.com/cloudsdktool/cloud-sdk")
    ]

    assert images, "no cloud-sdk steps found"
    for image in images:
        _, _, tag = image.partition(":")
        assert tag and tag != "latest", f"{image} must pin an explicit version tag"


def test_suite_gates_the_build_before_the_image_is_published():
    test_index = _index_of("python -m pytest")
    push_index = _index_of('"push"')

    assert test_index < push_index

    test_step = _steps()[test_index]
    assert "--volume" in json.dumps(test_step)
    assert "PYTHONPATH=/workspace" in json.dumps(test_step)


def test_deploy_is_request_billed_bounded_and_fail_closed():
    deploy_args = _step("--revision-suffix=$SHORT_SHA-$BUILD_ID")["args"]

    assert "--cpu-throttling" in deploy_args
    assert "--no-cpu-throttling" not in deploy_args
    assert "--min-instances=0" in deploy_args
    assert "--max-instances=1" in deploy_args
    assert "--no-traffic" in deploy_args
    assert "--revision-suffix=$SHORT_SHA-$BUILD_ID" in deploy_args
    assert (
        "--update-env-vars=FINVIEW_ENV=production,"
        "FINVIEW_REQUEST_SCOPED_RUNTIME=true"
    ) in deploy_args


def test_the_startup_probe_runs_every_second():
    """Nobody is served until a probe passes. At one every 10 s, an app ready at 11 s was
    served at 20 s (production, 2026-12-28). Cloud Run wants timeout <= period."""
    [flag] = [
        a for a in _step("--revision-suffix=$SHORT_SHA-$BUILD_ID")["args"]
        if a.startswith("--startup-probe=")
    ]
    probe = dict(kv.split("=") for kv in flag.removeprefix("--startup-probe=").split(","))

    assert probe["httpGet.path"] == "/api/health/ready"
    assert (probe["periodSeconds"], probe["timeoutSeconds"]) == ("1", "1")
    # The time a start is allowed before the revision is given up.
    assert int(probe["periodSeconds"]) * int(probe["failureThreshold"]) == 240


def test_each_build_gets_its_own_revision_name():
    """A re-run of the same commit must not land on the revision a failed build left.

    Cloud Run will not delete the latest created revision, so a name derived from
    the commit alone stayed taken by the dead candidate and every retry failed with
    its old error. The rollout step must look for the same name the deploy created.
    """
    deploy_args = _step("--revision-suffix=$SHORT_SHA-$BUILD_ID")["args"]
    rollout = json.dumps(_step("REVISION="))

    assert "--revision-suffix=$SHORT_SHA-$BUILD_ID" in deploy_args
    assert 'REVISION=\\"finview-api-$SHORT_SHA-$BUILD_ID\\"' in rollout
    # Cloud Run names are DNS labels of at most 63 characters; a build id is a UUID.
    assert len("finview-api-") + 7 + 1 + 36 <= 63


def test_deploy_pins_both_service_and_revision_scaling_scopes():
    """`--min`/`--max` are service-level; `--min-instances`/`--max-instances` are
    revision-level. They are not aliases -- the effective cap is the lower of the
    two, so leaving either scope unpinned lets that scope drift."""
    deploy_args = _step("--revision-suffix=$SHORT_SHA-$BUILD_ID")["args"]

    assert "--min=0" in deploy_args
    assert "--max=1" in deploy_args
    assert "--min-instances=0" in deploy_args
    assert "--max-instances=1" in deploy_args


def test_rollout_serializes_builds_and_pauses_periodic_callers():
    rollout = _step("update-traffic")["args"][-1]

    assert "gcloud builds cancel" in rollout
    assert "did not stop; refusing to change traffic" in rollout
    assert "gcloud scheduler jobs pause" in rollout
    assert '"$$LIVE" = "$$REVISION"' in rollout
    assert '"$$LATEST" = "$$REVISION"' in rollout


def test_rollout_resumes_every_periodic_caller_it_pauses():
    """A rollout that pauses the Scheduler jobs must put every one of them back.

    Nothing did. Each deploy paused `geo-intel-cycle`, `options-agent-cycle` and
    `zonas-clave-cycle` before switching traffic and the build ended green with
    all three still PAUSED, so production stopped calling the `/cron` endpoints
    entirely: Ideas, Monitor de opciones and Zonas Clave quietly stopped
    producing and no log, check or status anywhere said why.
    """
    rollout = _step("update-traffic")["args"][-1]

    assert "gcloud scheduler jobs resume" in rollout
    # Both loops read the same list, so a fourth pipeline cannot be paused
    # without also being resumed.
    assert rollout.count("for JOB in $$SCHEDULER_JOBS; do") == 2
    for job in (
        "geo-intel-cycle",
        "geo-intel-audit",
        "options-agent-cycle",
        "zonas-clave-cycle",
        "ibkr-sync-daily",
    ):
        assert job in rollout

    # An EXIT trap, not a trailing command: the rollback path exits non-zero and
    # the supersession path exits early, and both must still leave the jobs running.
    trap_index = rollout.index("trap 'resume_periodic_callers || exit 1' EXIT")
    assert trap_index < rollout.index("gcloud scheduler jobs pause")

    # Resuming is not evidence of running: FAILED_PRECONDITION on an already
    # ENABLED job is expected, so the state is what the build asserts on.
    assert '"$$STATE" != "ENABLED"' in rollout
    assert "Periodic callers are not running after the rollout" in rollout
