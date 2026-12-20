/** The red box at the top of a pop-up form. Shows nothing when there are no messages. */
export default function ErrorList({ errors }: { errors: string[] }) {
  if (errors.length === 0) return null
  return (
    <div
      role="alert"
      className="flex flex-col gap-1.5 rounded-[18px] bg-red-pastel px-[18px] py-4 text-[13.5px] font-semibold leading-[1.5] text-red-dark"
    >
      {errors.map((message) => (
        <span key={message}>{message}</span>
      ))}
    </div>
  )
}
