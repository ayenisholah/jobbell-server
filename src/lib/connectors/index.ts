import { SourceKind } from "@prisma/client";
import type { Connector } from "@/lib/types";
import { ashbyConnector } from "@/lib/connectors/ashby";
import { emailConnector } from "@/lib/connectors/email";
import { greenhouseConnector } from "@/lib/connectors/greenhouse";
import { leverConnector } from "@/lib/connectors/lever";
import { remoteOkConnector } from "@/lib/connectors/remote-ok";
import { wwrConnector } from "@/lib/connectors/wwr";
import { browserBoardConnector } from "@/lib/connectors/browser-board";

const connectors: Partial<Record<SourceKind, Connector>> = {
  WWR_RSS: wwrConnector,
  GREENHOUSE: greenhouseConnector,
  LEVER: leverConnector,
  ASHBY: ashbyConnector,
  EMAIL_ALERT: emailConnector,
  LINKEDIN_BROWSER: browserBoardConnector(SourceKind.LINKEDIN_BROWSER),
  INDEED_BROWSER: browserBoardConnector(SourceKind.INDEED_BROWSER),
  WELLFOUND_BROWSER: browserBoardConnector(SourceKind.WELLFOUND_BROWSER),
  JOBRIGHT_BROWSER: browserBoardConnector(SourceKind.JOBRIGHT_BROWSER),
  REMOTE_CO_BROWSER: browserBoardConnector(SourceKind.REMOTE_CO_BROWSER),
  REMOTE_OK: remoteOkConnector,
};

export function connectorFor(kind: SourceKind) {
  const connector = connectors[kind];
  if (!connector) throw new Error(`Connector ${kind} is not implemented`);
  return connector;
}
