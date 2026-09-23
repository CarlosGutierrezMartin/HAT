import type { ApiBoard, ApiCard } from "@hat/core";
import { BOARD_COLUMNS, type BoardColumn } from "@hat/core/enums";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { Ellipsis, Plus, Timer, TriangleAlert, Wrench } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Dialog,
  DialogTrigger,
  Form,
  Heading,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  Menu,
  MenuItem,
  MenuTrigger,
  Modal,
  ModalOverlay,
  Popover,
  Select,
  SelectValue,
  TextField,
} from "react-aria-components";
import { useTranslation } from "react-i18next";
import { api, send } from "../api.ts";
import { useAnnounce } from "../components/Announcer.tsx";
import { ErrorState, Loading } from "../components/States.tsx";
import { AgentName, COLUMN_STYLE } from "../components/status.tsx";
import { formatDuration } from "../format.ts";

type Action = "accept" | "drop" | "reopen" | "open";

function runDurationMs(card: ApiCard): number | null {
  const run = card.latestRun;
  if (!run) return null;
  return Date.parse(run.endedAt ?? run.lastEventAt) - Date.parse(run.startedAt);
}

const button =
  "inline-flex items-center gap-1.5 rounded border border-line bg-surface px-3 py-1.5 text-text outline-none hover:bg-surface-2 data-[pressed]:bg-surface-2";

function CardActions({
  card,
  onAction,
}: {
  card: ApiCard;
  onAction: (card: ApiCard, action: Action) => void;
}) {
  const { t } = useTranslation();
  const title = card.title ?? t("web.board.untitled");
  const closed = card.column === "done" || card.column === "dropped";
  return (
    <MenuTrigger>
      <Button
        aria-label={t("web.board.actions", { title })}
        className="rounded p-1 text-muted outline-none hover:bg-surface-2"
      >
        <Ellipsis aria-hidden size={18} />
      </Button>
      <Popover className="min-w-48 rounded-lg border border-line bg-surface p-1 shadow-lg">
        <Menu
          className="outline-none"
          onAction={(key) => onAction(card, key as Action)}
          aria-label={t("web.board.moveTo")}
        >
          {!closed && (
            <MenuItem
              id="accept"
              className="cursor-default rounded px-3 py-1.5 outline-none data-[focused]:bg-surface-2"
            >
              {t("web.board.moveToColumn", { column: t("web.columns.done") })}
            </MenuItem>
          )}
          {!closed && (
            <MenuItem
              id="drop"
              className="cursor-default rounded px-3 py-1.5 outline-none data-[focused]:bg-surface-2"
            >
              {t("web.board.moveToColumn", { column: t("web.columns.dropped") })}
            </MenuItem>
          )}
          {closed && (
            <MenuItem
              id="reopen"
              className="cursor-default rounded px-3 py-1.5 outline-none data-[focused]:bg-surface-2"
            >
              {t("web.board.reopen")}
            </MenuItem>
          )}
          {card.latestRun && (
            <MenuItem
              id="open"
              className="cursor-default rounded px-3 py-1.5 outline-none data-[focused]:bg-surface-2"
            >
              {t("web.board.openRun")}
            </MenuItem>
          )}
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}

function Card({
  card,
  onAction,
}: {
  card: ApiCard;
  onAction: (card: ApiCard, action: Action) => void;
}) {
  const { t } = useTranslation();
  const run = card.latestRun;
  const duration = runDurationMs(card);
  const title = card.title ?? t("web.board.untitled");
  return (
    <article
      className="rounded-md border border-line bg-surface p-[var(--card-pad)] shadow-[0_1px_0_var(--line)]"
      style={{ borderLeft: `4px solid ${COLUMN_STYLE[card.column].color}` }}
      data-testid="card"
      data-task-id={card.taskId}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-bold leading-snug">
          {run ? (
            <Link
              to="/runs/$runId"
              params={{ runId: run.id }}
              className="text-text hover:underline"
            >
              {title}
            </Link>
          ) : (
            title
          )}
        </h3>
        <CardActions card={card} onAction={onAction} />
      </div>
      {run ? (
        <dl className="mono mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
          <div className="flex gap-1">
            <dt className="sr-only">{t("web.run.agent")}</dt>
            <dd className="font-sans">
              <AgentName source={run.source} />
            </dd>
          </div>
          {duration !== null && (
            <div className="flex items-center gap-1">
              <dt>
                <Timer aria-hidden size={12} />
                <span className="sr-only">{t("web.board.duration")}</span>
              </dt>
              <dd>{formatDuration(duration)}</dd>
            </div>
          )}
          <div className="flex items-center gap-1">
            <dt>
              <Wrench aria-hidden size={12} />
              <span className="sr-only">{t("web.board.tools")}</span>
            </dt>
            <dd>{run.toolCalls}</dd>
          </div>
          {run.toolFailures > 0 && (
            <div className="flex items-center gap-1" style={{ color: "var(--st-dropped)" }}>
              <dt>
                <TriangleAlert aria-hidden size={12} />
                <span className="sr-only">{t("web.board.failures")}</span>
              </dt>
              <dd>{run.toolFailures}</dd>
            </div>
          )}
          {card.attempts > 1 && <div>{t("web.board.attempts", { count: card.attempts })}</div>}
        </dl>
      ) : (
        <p className="mt-2 text-xs text-muted">{t("web.board.noRuns")}</p>
      )}
    </article>
  );
}

function Column({
  column,
  cards,
  onAction,
}: {
  column: BoardColumn;
  cards: ApiCard[];
  onAction: (c: ApiCard, a: Action) => void;
}) {
  const { t } = useTranslation();
  const { icon: Icon, color } = COLUMN_STYLE[column];
  const id = `col-${column}`;
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col rounded-lg bg-surface-2/70 p-2">
      {column === "needs_you" && (
        <div aria-hidden className="hazard -mx-2 -mt-2 mb-2 h-1.5 rounded-t-lg" />
      )}
      <header className="mb-2 px-1">
        <h2 id={id} className="signage flex items-center gap-2 text-base" style={{ color }}>
          <Icon aria-hidden size={16} strokeWidth={2.25} />
          <span className="text-text">{t(`web.columns.${column}`)}</span>
          <span className="mono ml-auto text-xs text-muted">{cards.length}</span>
        </h2>
        <p className="text-xs text-muted">{t(`web.columnHints.${column}`)}</p>
      </header>
      {cards.length === 0 ? (
        <p className="px-1 py-4 text-center text-sm text-muted">{t("web.board.emptyColumn")}</p>
      ) : (
        <ul
          className="flex flex-col gap-[var(--gap)]"
          aria-label={t("web.board.count", { count: cards.length })}
        >
          {cards.map((card) => (
            <li key={card.taskId}>
              <Card card={card} onAction={onAction} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { id: string; label: string }[];
}) {
  return (
    <Select
      selectedKey={value}
      onSelectionChange={(k) => onChange(String(k))}
      className="flex items-center gap-2"
    >
      <Label className="text-sm text-muted">{label}</Label>
      <Button className={button}>
        <SelectValue />
      </Button>
      <Popover className="min-w-40 rounded-lg border border-line bg-surface p-1 shadow-lg">
        <ListBox className="outline-none">
          {options.map((o) => (
            <ListBoxItem
              key={o.id}
              id={o.id}
              className="cursor-default rounded px-3 py-1.5 outline-none data-[focused]:bg-surface-2 data-[selected]:font-bold"
            >
              {o.label}
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </Select>
  );
}

function NewTask({ projectId }: { projectId: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const create = useMutation({
    mutationFn: (title: string) => send("/api/tasks", "POST", { projectId, title }),
    onSuccess: () => client.invalidateQueries(),
  });
  return (
    <DialogTrigger>
      <Button className={button}>
        <Plus aria-hidden size={16} />
        {t("web.board.newTask")}
      </Button>
      <ModalOverlay className="fixed inset-0 z-20 flex items-center justify-center bg-black/40 p-4">
        <Modal className="w-full max-w-md rounded-lg border border-line bg-surface p-6 shadow-xl">
          <Dialog className="outline-none">
            {({ close }) => (
              <Form
                onSubmit={(e) => {
                  e.preventDefault();
                  const title = String(new FormData(e.currentTarget).get("title") ?? "").trim();
                  if (title) create.mutate(title, { onSuccess: close });
                }}
              >
                <Heading slot="title" className="signage text-xl">
                  {t("web.board.newTaskTitle")}
                </Heading>
                <TextField name="title" isRequired autoFocus className="mt-4 flex flex-col gap-1">
                  <Label>{t("web.board.taskTitle")}</Label>
                  <Input maxLength={500} className="rounded border border-line bg-bg px-3 py-2" />
                </TextField>
                <div className="mt-6 flex justify-end gap-2">
                  <Button className={button} onPress={close}>
                    {t("web.board.cancel")}
                  </Button>
                  <Button
                    type="submit"
                    className={`${button} font-bold`}
                    isDisabled={create.isPending}
                  >
                    {t("web.board.create")}
                  </Button>
                </div>
              </Form>
            )}
          </Dialog>
        </Modal>
      </ModalOverlay>
    </DialogTrigger>
  );
}

export function Board() {
  const { t } = useTranslation();
  const { projectId } = useParams({ from: "/projects/$projectId/board" });
  const client = useQueryClient();
  const announce = useAnnounce();
  const navigate = useNavigate();
  const [agent, setAgent] = useState("all");
  const [goal, setGoal] = useState("all");
  const board = useQuery({
    queryKey: ["board", projectId],
    queryFn: () => api<ApiBoard>(`/api/projects/${projectId}/board`),
  });

  const act = useMutation({
    mutationFn: ({ card, action }: { card: ApiCard; action: Exclude<Action, "open"> }) =>
      send(`/api/tasks/${encodeURIComponent(card.taskId)}`, "PATCH", { action }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["board", projectId] }),
  });
  const onAction = (card: ApiCard, action: Action) => {
    if (action === "open") {
      if (card.latestRun)
        void navigate({ to: "/runs/$runId", params: { runId: card.latestRun.id } });
      return;
    }
    act.mutate({ card, action });
  };

  // Announce column changes of cards (brief §14: aria-live, not flooding).
  const previous = useRef<Map<string, BoardColumn> | null>(null);
  useEffect(() => {
    if (!board.data) return;
    const next = new Map<string, BoardColumn>();
    for (const column of BOARD_COLUMNS)
      for (const card of board.data.columns[column]) next.set(card.taskId, column);
    if (previous.current) {
      for (const column of BOARD_COLUMNS) {
        for (const card of board.data.columns[column]) {
          const before = previous.current.get(card.taskId);
          if (before && before !== column) {
            announce(
              t("web.board.moved", {
                title: card.title ?? t("web.board.untitled"),
                column: t(`web.columns.${column}`),
              }),
            );
          }
        }
      }
    }
    previous.current = next;
  }, [board.data, announce, t]);

  const filtered = useMemo(() => {
    if (!board.data) return null;
    const keep = (card: ApiCard) =>
      (agent === "all" || card.latestRun?.source === agent) &&
      (goal === "all" || (goal === "none" ? card.goalId === null : card.goalId === goal));
    return Object.fromEntries(
      BOARD_COLUMNS.map((c) => [c, board.data.columns[c].filter(keep)]),
    ) as Record<BoardColumn, ApiCard[]>;
  }, [board.data, agent, goal]);

  if (board.isPending) return <Loading />;
  if (board.isError || !filtered)
    return <ErrorState error={board.error} retry={() => board.refetch()} />;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="signage mr-auto text-3xl">{t("web.board.title")}</h1>
        <fieldset className="m-0 flex flex-wrap items-center gap-3 border-0 p-0">
          <legend className="sr-only">{t("web.board.filters")}</legend>
          <FilterSelect
            label={t("web.board.agent")}
            value={agent}
            onChange={setAgent}
            options={[
              { id: "all", label: t("web.board.all") },
              { id: "claude-code", label: t("web.agents.claude-code") },
              { id: "codex", label: t("web.agents.codex") },
            ]}
          />
          <FilterSelect
            label={t("web.board.goal")}
            value={goal}
            onChange={setGoal}
            options={[
              { id: "all", label: t("web.board.all") },
              { id: "none", label: t("web.board.noGoal") },
              ...board.data.goals.map((g) => ({ id: g.id, label: g.title })),
            ]}
          />
        </fieldset>
        <NewTask projectId={projectId} />
      </div>
      <p className="mb-3 text-sm text-muted">{t("web.shortcuts.hint")}</p>
      <div className="grid gap-[var(--gap)] md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {BOARD_COLUMNS.map((column) => (
          <Column key={column} column={column} cards={filtered[column]} onAction={onAction} />
        ))}
      </div>
    </div>
  );
}
