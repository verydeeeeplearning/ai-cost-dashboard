import styles from './page-header.module.css'

export function PageHeader({
  title,
  description,
}: {
  readonly title: string
  readonly description: string
}) {
  return (
    <header className={styles.header}>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.description}>{description}</p>
    </header>
  )
}
