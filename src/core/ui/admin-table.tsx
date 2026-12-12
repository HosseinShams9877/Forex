import type { ReactNode } from "react";
import { getTranslator } from "@/core/i18n/server";

import { TableWrapper, Table, THead, TBody, TR, TH, TD } from "./table";

export async function AdminTable({
  headers, rows, empty = "No results.",
}: {
  headers: readonly string[];
  rows: { id: string; cells: ReactNode[] }[];
  empty?: string;
}) {
  const t = await getTranslator();
  if (!rows.length) return <p className="rounded-lg border border-border bg-surface p-5 text-sm text-subtle">{t(empty)}</p>;
  return (
    <TableWrapper>
      <Table>
        <THead><TR>{headers.map((label) => <TH scope="col" key={label}>{t(label)}</TH>)}</TR></THead>
        <TBody>
          {rows.map(({ id, cells }) => (
            <TR key={id}>{cells.map((cell, column) => <TD key={headers[column]}>{cell}</TD>)}</TR>
          ))}
        </TBody>
      </Table>
    </TableWrapper>
  );
}
