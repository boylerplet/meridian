import asyncio

from core.config_loader import GeneratorConfig, MachineInstanceConfig, MachineTypeConfig, MetricConfig
from core.machine_manager import MachineManager


def _type_config(nominal=50.0):
    return MachineTypeConfig(
        name="Furnace",
        metrics=[MetricConfig(id="temp", unit="celsius", min=0.0, max=100.0, nominal=nominal, variance=5.0)],
    )


def _instance(node_id="n-1", interval=30, machine_type="furnace"):
    return MachineInstanceConfig(id=node_id, name="Furnace 1", machine_type=machine_type, interval_seconds=interval)


async def test_sync_starts_machine_for_new_device():
    manager = MachineManager(asyncio.Queue())
    config = GeneratorConfig(machines=[_instance()], machine_types={"furnace": _type_config()})

    manager.sync(config)

    assert manager.running_ids == {"n-1"}
    manager._tasks["n-1"].cancel()


async def test_sync_stops_removed_device():
    manager = MachineManager(asyncio.Queue())
    config = GeneratorConfig(machines=[_instance()], machine_types={"furnace": _type_config()})
    manager.sync(config)

    manager.sync(GeneratorConfig(machines=[], machine_types={}))

    assert manager.running_ids == set()


async def test_sync_leaves_unchanged_machine_running():
    manager = MachineManager(asyncio.Queue())
    config = GeneratorConfig(machines=[_instance()], machine_types={"furnace": _type_config()})
    manager.sync(config)
    original_task = manager._tasks["n-1"]

    manager.sync(GeneratorConfig(machines=[_instance()], machine_types={"furnace": _type_config()}))

    assert manager._tasks["n-1"] is original_task
    original_task.cancel()


async def test_sync_restarts_machine_whose_interval_changed():
    manager = MachineManager(asyncio.Queue())
    config = GeneratorConfig(machines=[_instance(interval=30)], machine_types={"furnace": _type_config()})
    manager.sync(config)
    original_task = manager._tasks["n-1"]

    manager.sync(GeneratorConfig(machines=[_instance(interval=45)], machine_types={"furnace": _type_config()}))

    assert manager._tasks["n-1"] is not original_task
    assert original_task.cancelled() or original_task.cancelling() > 0
    manager._tasks["n-1"].cancel()


async def test_sync_restarts_machine_whose_type_config_changed():
    manager = MachineManager(asyncio.Queue())
    config = GeneratorConfig(machines=[_instance()], machine_types={"furnace": _type_config(nominal=50.0)})
    manager.sync(config)
    original_task = manager._tasks["n-1"]

    manager.sync(GeneratorConfig(machines=[_instance()], machine_types={"furnace": _type_config(nominal=60.0)}))

    assert manager._tasks["n-1"] is not original_task
    manager._tasks["n-1"].cancel()


async def test_sync_multiple_devices_independent():
    manager = MachineManager(asyncio.Queue())
    config = GeneratorConfig(
        machines=[_instance("n-1"), _instance("n-2")],
        machine_types={"furnace": _type_config()},
    )
    manager.sync(config)

    assert manager.running_ids == {"n-1", "n-2"}
    for task in manager._tasks.values():
        task.cancel()
