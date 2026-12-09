import type { ApiBoard, ApiCard } from "@hat/core";
import { BOARD_COLUMNS, type BoardColumn } from "@hat/core/enums";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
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
import { Glyph } from "../components/Glyph.tsx";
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
  "inline-flex items-center gap-1.5 border border-line bg-bg px-3 py-1 text-text outline-none hover:border-[var(--brand)] data-[pressed]:bg-surface-2";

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
        className="px-1 text-muted outline-none hover:bg-surface-2 hover:text-text"
      >
        <Glyph char="[…]" />
      </Button>
      <Popover className="min-w-48 border border-line bg-surface p-1">
        <Menu
          className="outline-none"
          onAction={(key) => onAction(card, key as Action)}
          aria-label={t("web.board.moveTo")}
        >
          {!closed && (
            <MenuItem
              id="accept"
              className="cursor-default px-3 py-1.5 outline-none data-[focused]:bg-surface-2"
            >
              {t("web.board.moveToColumn", { column: t("web.columns.done") })}
            </MenuItem>
          )}
          {!closed && (
            <MenuItem
              id="drop"
              className="cursor-default px-3 py-1.5 outline-none data-[focused]:bg-surface-2"
            >
              {t("web.board.moveToColumn", { column: t("web.columns.dropped") })}
            </MenuItem>
          )}
          {closed && (
            <MenuItem
              id="reopen"
              className="cursor-default px-3 py-1.5 outline-none data-[focused]:bg-surface-2"
            >
              {t("web.board.reopen")}
            </MenuItem>
          )}
          {card.latestRun && (
            <MenuItem
              id="open"
              className="cursor-default px-3 py-1.5 outline-none data-[focused]:bg-surface-2"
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
      className="border-l-2 py-[var(--card-pad)] pr-1 pl-3"
      style={{
        borderColor: card.column === "needs_you" ? "var(--st-needs)" : "var(--line)",
        background:
          card.column === "needs_you"
            ? "color-mix(in srgb, var(--st-needs) 9%, transparent)"
            : undefined,
      }}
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
            <dd className="text-text">
              <AgentName source={run.source} />
            </dd>
          </div>
          {duration !== null && (
            <div className="flex items-center gap-1">
              <dt className="sr-only">{t("web.board.duration")}</dt>
              <dd>{formatDuration(duration)}</dd>
            </div>
          )}
          <div className="flex items-center gap-1">
            <dt>{t("web.board.tools")}</dt>
            <dd>{run.toolCalls}</dd>
          </div>
          {run.toolFailures > 0 && (
            <div className="flex items-center gap-1" style={{ color: "var(--st-dropped)" }}>
              <dt>
                <Glyph char="✕ " />
                {t("web.board.failures")}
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
  const { glyph, color } = COLUMN_STYLE[column];
  const id = `col-${column}`;
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col">
      <header className="mb-2">
        <h2 id={id} className="signage rule-heading text-sm" style={{ color }}>
          <Glyph char={glyph} />
          <span>{t(`web.columns.${column}`)}</span>
          <span className="font-normal">{cards.length}</span>
        </h2>
        <p className="text-xs text-muted">{t(`web.columnHints.${column}`)}</p>
      </header>
      {cards.length === 0 ? (
        <p className="border-l-2 border-line py-2 pl-3 text-sm text-muted">
          {t("web.board.emptyColumn")}
        </p>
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
      <Popover className="min-w-40 border border-line bg-surface p-1">
        <ListBox className="outline-none">
          {options.map((o) => (
            <ListBoxItem
              key={o.id}
              id={o.id}
              className="cursor-default px-3 py-1.5 outline-none data-[focused]:bg-surface-2 data-[selected]:font-bold"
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
        <Glyph char="+" />
        {t("web.board.newTask")}
      </Button>
      <ModalOverlay className="fixed inset-0 z-20 flex items-center justify-center bg-black/40 p-4">
        <Modal className="w-full max-w-md border border-line bg-surface p-6">
          <Dialog className="outline-none">
            {({ close }) => (
              <Form
                onSubmit={(e) => {
                  e.preventDefault();
                  const title = String(new FormData(e.currentTarget).get("title") ?? "").trim();
                  if (title) create.mutate(title, { onSuccess: close });
                }}
              >
                <Heading slot="title" className="signage text-lg">
                  {t("web.board.newTaskTitle")}
                </Heading>
                <TextField name="title" isRequired autoFocus className="mt-4 flex flex-col gap-1">
                  <Label>{t("web.board.taskTitle")}</Label>
                  <Input maxLength={500} className="border border-line bg-bg px-3 py-2" />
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
        <h1 className="signage mr-auto text-2xl">{t("web.board.title")}</h1>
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
      <div className="grid gap-[var(--gap)] md:grid-cols-2 lg:grid-cols-3 min-[1360px]:grid-cols-6">
        {BOARD_COLUMNS.map((column) => (
          <Column key={column} column={column} cards={filtered[column]} onAction={onAction} />
        ))}
      </div>
    </div>
  );
}
