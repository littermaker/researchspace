"""List or invoke an explicitly selected tool on a local MCP stdio server."""

import asyncio, json, sys
from pathlib import Path
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
import os


async def connect(tool="", params=None, program=None):
    config = program or [sys.executable, str(Path(__file__).with_name("mcp_server.py"))]
    env = {
        k: v
        for k, v in os.environ.items()
        if k
        in (
            "RS_HOME",
            "PYTHONUTF8",
            "PYTHONDONTWRITEBYTECODE",
            "SYSTEMROOT",
            "PATH",
            "TEMP",
            "TMP",
            "HOME",
            "USERPROFILE",
            "LOCALAPPDATA",
        )
    }
    async with stdio_client(
        StdioServerParameters(command=config[0], args=config[1:], env=env)
    ) as (src, dst):
        async with ClientSession(src, dst) as session:
            await session.initialize()
            tools = (await session.list_tools()).tools
            if not tool:
                return [x.name for x in tools]
            if tool not in {x.name for x in tools}:
                raise ValueError("Unknown tool")
            response = await session.call_tool(tool, params or {})
            if response.isError:
                raise RuntimeError(str(response.content))
            return [x.text for x in response.content if x.type == "text"]


if __name__ == "__main__":
    args = sys.argv[1:]
    print(
        json.dumps(
            asyncio.run(
                connect(
                    args[0] if args else "",
                    json.loads(args[1]) if len(args) > 1 else {},
                    args[2:] or None,
                )
            ),
            ensure_ascii=False,
            indent=2,
        )
    )
