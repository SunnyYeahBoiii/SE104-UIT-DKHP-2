import Link from 'next/link'

import { Card } from './ui'

type Todo = { key: string; href: string; title: string; detail: string; count: number }

/** "Việc cần xử lý" on both staff dashboards; the whole row is the touch target. */
export function TodoList({
  todos,
  testId,
  children,
}: {
  todos: Todo[]
  testId: string
  children?: React.ReactNode
}) {
  return (
    <Card>
      <h2 className="mb-3 text-base font-semibold text-ink md:text-lg">Việc cần xử lý</h2>
      <ul data-testid={testId} className="space-y-2">
        {todos.map((todo) => (
          <li
            key={todo.key}
            className="relative flex items-start justify-between gap-3 rounded-sm border border-line p-3 hover:border-brand-200 hover:bg-brand-50"
          >
            <div className="min-w-0">
              <Link
                href={todo.href}
                className="text-sm font-semibold text-brand-700 after:absolute after:inset-0"
              >
                {todo.title}
              </Link>
              <p className="mt-1 text-xs text-muted">{todo.detail}</p>
            </div>
            <span className="tabular shrink-0 rounded-sm bg-brand-50 px-2 py-1 text-xs font-semibold text-brand-700">
              {todo.count}
            </span>
          </li>
        ))}
        {todos.length === 0 ? (
          <li className="text-sm text-muted">Không có việc nào tồn đọng.</li>
        ) : null}
      </ul>
      {children}
    </Card>
  )
}
